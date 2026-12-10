const accountPage = document.getElementById("accountPage");
const ACCOUNT_SYNC_WARNINGS = {
    error: "Eşitlenemedi, sonra yeniden denenecek",
    too_big: "Veri sınırı aşıldı (5 MB)",
    logged_out: "Oturum kapandı, yeniden giriş yap"
};
let accountAvailabilityMemory = null;
let accountButtonSignature = null;
let accountPageInfo = null;
let accountPageBusy = false;
let accountPageGoogleScript = null;

function accountAvailability() {
    let cached = syncReadJson("account:enabled");
    if (cached) return cached;
    try { return JSON.parse(sessionStorage.getItem("account:enabled")) || accountAvailabilityMemory; }
    catch (error) { return accountAvailabilityMemory; }
}

function accountRememberAvailability(value) {
    accountAvailabilityMemory = { value, at: Date.now() };
    let raw = JSON.stringify(accountAvailabilityMemory);
    try { localStorage.setItem("account:enabled", raw); } catch (error) {}
    try { sessionStorage.setItem("account:enabled", raw); } catch (error) {}
}

function accountElement(tag, className = "", content = "") {
    let element = document.createElement(tag);
    if (className) element.className = className;
    if (content) element.textContent = content;
    return element;
}

function accountName(user) {
    return user.name || user.email || "Hesabım";
}

function accountAvatar(user) {
    let avatar = accountElement("span", "account-avatar");
    avatar.setAttribute("aria-hidden", "true");
    if (!user) {
        avatar.classList.add("account-person");
        return avatar;
    }
    let initial = Array.from(accountName(user).trim())[0]?.toLocaleUpperCase("tr-TR") || "?";
    avatar.textContent = initial;
    try {
        let url = new URL(user.picture);
        if (url.protocol === "https:" || url.protocol === "http:") {
            let image = document.createElement("img");
            image.alt = "";
            image.referrerPolicy = "no-referrer";
            image.addEventListener("error", () => {
                image.replaceWith(accountElement("span", "", initial));
            }, { once: true });
            image.src = url.href;
            avatar.replaceChildren(image);
        }
    } catch (error) {}
    return avatar;
}

function accountRenderButton() {
    let foot = document.querySelector(".sidebar-foot");
    if (!foot) return;
    let button = document.getElementById("accountButton");
    if (accountAvailability()?.value !== true) {
        button?.remove();
        return;
    }
    if (!button) {
        button = accountElement("a", "account-button");
        button.id = "accountButton";
        button.href = "hesap.html";
        foot.prepend(button);
    }
    let user = syncReadJson("sync:account");
    let label = user ? accountName(user) : "Giriş yap";
    let warning = ACCOUNT_SYNC_WARNINGS[syncState()];
    let signature = JSON.stringify([Boolean(user), label, user?.picture, warning]);
    if (button.firstChild && signature === accountButtonSignature) return;
    accountButtonSignature = signature;
    button.setAttribute("aria-label", user ? `Hesabım: ${label}` : label);
    if (warning) {
        button.title = warning;
        button.setAttribute("aria-description", warning);
    } else {
        button.removeAttribute("title");
        button.removeAttribute("aria-description");
    }
    if (accountPage) button.setAttribute("aria-current", "page");
    let avatar = accountAvatar(user);
    if (warning) {
        let dot = accountElement("span", "account-warning");
        dot.setAttribute("aria-hidden", "true");
        avatar.appendChild(dot);
    }
    button.replaceChildren(avatar, accountElement("span", "account-button-name", label));
}

async function accountApi(path, method = "GET", body = {}) {
    let options = { method, credentials: "same-origin", cache: "no-store" };
    if (method !== "GET") {
        options.headers = { "Content-Type": "application/json" };
        options.body = JSON.stringify(body);
    }
    let response;
    try { response = await fetch(apiUrl(path), options); }
    catch (error) { throw new Error("Sunucuya ulaşılamadı. Bağlantını kontrol edip yeniden dene."); }
    let data = await response.json().catch(() => null);
    if (!response.ok || !data) {
        throw new Error(typeof data?.error === "string" ? data.error : "Hesap işlemi tamamlanamadı. Yeniden dene.");
    }
    return data;
}

function accountUseUser(user, reset = false) {
    let previous = syncReadJson("sync:account");
    if (previous && previous.email !== user.email && !syncClearLocal()) {
        throw new Error("Önceki hesabın tarayıcıdaki verileri silinemedi.");
    }
    try {
        if (reset || previous?.email !== user.email) {
            localStorage.setItem("sync:rev", "0");
            localStorage.removeItem("sync:shadow");
            localStorage.removeItem("sync:last");
            localStorage.removeItem("sync:state");
        } else if (syncState() === "logged_out") {
            localStorage.removeItem("sync:state");
        }
        localStorage.setItem("sync:account", JSON.stringify(user));
    } catch (error) {
        throw new Error("Hesap bilgisi bu tarayıcıya kaydedilemedi.");
    }
    syncNotify();
}

async function accountCheck() {
    let data = await accountApi("/api/account");
    accountRememberAvailability(data.enabled);
    if (data.enabled) {
        if (data.user) accountUseUser(data.user);
        else if (syncEnabled()) syncSetState("logged_out");
    }
    return data;
}

// "Açık" bilgisi bir gün geçerli; "kapalı" ya da yanıtsız kalan denetim bir dakika sonra yeniden sorulur
// (yoksa üyelik sonradan açılınca bu tarayıcıda hesap düğmesi hiç görünmez).
function accountAvailabilityStale(cached) {
    let age = Date.now() - (cached?.at || 0);
    return cached?.value === true ? age >= 86400000 : age >= 60000;
}

async function accountProbe() {
    try {
        await syncWithLock(async () => {
            let cached = accountAvailability();
            if (!accountAvailabilityStale(cached)) return;
            accountRememberAvailability(null);
            await accountCheck();
        });
    } catch (error) {}
    accountRenderButton();
    syncPaused = accountAvailability()?.value !== true;
    if (document.readyState !== "loading") syncNow();
}

function accountPageMessage(message, error = false) {
    let status = document.getElementById("accountMessage");
    if (!status) return;
    status.textContent = message;
    status.classList.toggle("account-error", error);
}

function accountPagePaintSync() {
    let last = document.getElementById("accountLast");
    let status = document.getElementById("accountSyncStatus");
    if (!last || !status) return;
    let time = Number(syncRead("sync:last"));
    last.textContent = `Son eşitleme: ${time ? new Date(time).toLocaleString("tr-TR") : "Henüz eşitlenmedi"}`;
    let state = syncState();
    let warning = ACCOUNT_SYNC_WARNINGS[state];
    let message = warning || (state === "ok" ? "Verilerin eşitlendi." : "Eşitleme bekleniyor.");
    if (status.textContent !== message) status.textContent = message;
    status.classList.toggle("account-error", Boolean(warning));
}

function accountPageSyncChanged() {
    if (accountPageInfo?.user && syncState() === "logged_out" && !accountPageBusy) {
        accountPageInfo.user = null;
        syncPaused = true;
        accountPageRender(ACCOUNT_SYNC_WARNINGS.logged_out, true);
    } else {
        accountPagePaintSync();
    }
}

async function accountPageRun(work) {
    if (accountPageBusy) return;
    accountPageBusy = true;
    accountPageMessage("");
    let controls = Array.from(accountPage.querySelectorAll("button, input"));
    controls.forEach(control => { control.disabled = true; });
    try { await work(); }
    catch (error) { accountPageMessage(error.message, true); }
    finally {
        accountPageBusy = false;
        controls.forEach(control => { control.disabled = false; });
        accountPageSyncChanged();
    }
}

function accountPageButton(label, action, className = "") {
    let button = accountElement("button", className, label);
    button.type = "button";
    button.addEventListener("click", action);
    return button;
}

function accountPageLogin(path, body) {
    return accountPageRun(async () => {
        accountPageMessage("Giriş yapılıyor…");
        let user = await syncWithLock(async () => {
            let data = await accountApi(path, "POST", body);
            accountUseUser(data.user, true);
            return data.user;
        });
        accountPageInfo.user = user;
        syncPaused = false;
        await syncNow();
        accountPageRender();
    });
}

function accountPageLoadGoogle() {
    if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
    if (!accountPageGoogleScript) {
        accountPageGoogleScript = new Promise((resolve, reject) => {
            let script = document.createElement("script");
            script.src = "https://accounts.google.com/gsi/client";
            script.async = true;
            script.addEventListener("load", () => resolve(window.google?.accounts?.id), { once: true });
            script.addEventListener("error", reject, { once: true });
            document.head.appendChild(script);
        });
    }
    return accountPageGoogleScript;
}

function accountPagePaintGoogle() {
    let container = document.getElementById("accountGoogle");
    let id = window.google?.accounts?.id;
    if (!id || !container?.dataset.ready) return;
    container.replaceChildren();
    id.renderButton(container, {
        theme: themeEffective() === "dark" ? "filled_black" : "outline",
        size: "large", text: "signin_with", locale: "tr"
    });
}

async function accountPageGoogle(container, clientId) {
    try {
        let id = await accountPageLoadGoogle();
        if (!container.isConnected) return;
        id.initialize({
            client_id: clientId,
            callback: response => {
                if (container.isConnected) accountPageLogin("/api/auth/google", { credential: response.credential });
            }
        });
        container.dataset.ready = "true";
        accountPagePaintGoogle();
    } catch (error) {
        if (container.isConnected) accountPageMessage("Google girişi yüklenemedi (ağ ya da engelleyici).", true);
    }
}

function accountPageTestForm() {
    let form = accountElement("form", "account-test");
    let heading = accountElement("h3", "", "Yerel test girişi");
    let subLabel = accountElement("label", "", "Kullanıcı kimliği");
    let nameLabel = accountElement("label", "", "Ad");
    let sub = document.createElement("input");
    sub.name = "sub";
    sub.pattern = "[A-Za-z0-9_\\-]{1,64}";
    sub.maxLength = 64;
    sub.required = true;
    let name = document.createElement("input");
    name.name = "name";
    name.required = true;
    let submit = accountElement("button", "ghost", "Test girişi yap");
    submit.type = "submit";
    subLabel.appendChild(sub);
    nameLabel.appendChild(name);
    form.append(heading, subLabel, nameLabel, submit);
    form.addEventListener("submit", event => {
        event.preventDefault();
        accountPageLogin("/api/auth/test", { sub: sub.value, name: name.value });
    });
    return form;
}

// Kullanıcı onay verdikten sonra başka bir sekmede oturum değişmiş olabilir.
function accountPageEnsureUser(user) {
    if (!user || syncReadJson("sync:account")?.email !== user.email) {
        throw new Error("Bu tarayıcıdaki oturum değişti. Hesap sayfasını yenileyip yeniden dene.");
    }
}

function accountPageSignOut() {
    let user = accountPageInfo.user;
    return accountPageRun(async () => {
        accountPageMessage("Çıkış yapılıyor…");
        syncPaused = true;
        try {
            await syncPending;
            await syncNow({ allowPaused: true });
            await syncWithLock(async () => {
                accountPageEnsureUser(user);
                await accountApi("/api/auth/logout", "POST");
                if (!syncClearLocal()) throw new Error("Bu tarayıcıdaki kayıtlı veriler silinemedi.");
                accountPageInfo.user = null;
            });
        } finally {
            syncPaused = !accountPageInfo.user;
        }
        try { window.google?.accounts?.id?.disableAutoSelect(); } catch (error) {}
        location.assign("index.html");
    });
}

function accountPageDelete() {
    let user = accountPageInfo.user;
    if (!confirm("Hesabın ve sunucudaki bütün verilerin kalıcı olarak silinir. Bu tarayıcıdaki veriler kalır. Emin misin?")) return;
    return accountPageRun(async () => {
        accountPageMessage("Hesap siliniyor…");
        syncPaused = true;
        try {
            await syncPending;
            await syncWithLock(async () => {
                accountPageEnsureUser(user);
                await accountApi("/api/account", "DELETE");
                if (!syncClearStorage(false)) throw new Error("Tarayıcıdaki hesap bilgisi silinemedi.");
                accountPageInfo.user = null;
            });
        } finally {
            syncPaused = !accountPageInfo.user;
        }
        accountPageRender("Hesabın ve sunucudaki verilerin silindi.");
    });
}

function accountPageProfile(user) {
    let profile = accountElement("div", "account-profile");
    let identity = accountElement("div");
    identity.append(accountElement("h3", "", accountName(user)), accountElement("p", "", user.email));
    profile.append(accountAvatar(user), identity);
    let last = accountElement("p", "account-note");
    last.id = "accountLast";
    let status = accountElement("p");
    status.id = "accountSyncStatus";
    status.setAttribute("role", "status");
    let actions = accountElement("div", "account-actions");
    actions.append(
        accountPageButton("Şimdi eşitle", () => accountPageRun(async () => {
            accountPageMessage("Eşitleniyor…");
            await syncNow();
            accountPageMessage("");
        })),
        accountPageButton("Çıkış yap", accountPageSignOut, "ghost")
    );
    let note = accountElement("p", "account-note", "Çıkınca bu tarayıcıdaki kayıtlı verilerin silinir (ortak bilgisayarlar için); hesabında durur.");
    let deletion = accountPageButton("Hesabımı ve verilerimi sil", accountPageDelete, "account-delete");
    return [profile, last, status, actions, note, deletion];
}

function accountPagePrivacy() {
    let panel = accountElement("article", "panel account-privacy");
    panel.append(
        accountElement("h3", "", "KVKK ve verilerin"),
        accountElement("p", "", "Google hesabının adı, e-postası ve profil fotoğrafı bağlantısı uygulamanın sunucusu ve veritabanında saklanır. Kayıtlı kelimelerin, kartların, tekrar geçmişin, Sözlük aramaların, Pekiştir, Gramer, Zaman çizgisi, IELTS, Sınav ve dikte ilerlemen ile video notların da aynı yerde saklanır."),
        accountElement("p", "", "Görünüm tercihlerin, teman ve dil seçimin tarayıcında kalır. Sunucudaki verilerini “Hesabımı ve verilerimi sil” düğmesiyle silebilirsin.")
    );
    return panel;
}

function accountPageRender(message = "", error = false) {
    let panel = accountElement("article", "panel");
    let status = accountElement("p", "account-message");
    status.id = "accountMessage";
    status.setAttribute("role", "status");
    panel.appendChild(status);
    accountPage.replaceChildren(panel);
    accountPageMessage(message, error);

    if (!accountPageInfo) {
        panel.appendChild(accountPageButton("Yeniden dene", accountPageLoad, "ghost"));
    } else if (!accountPageInfo.enabled) {
        panel.appendChild(accountElement("p", "", "Üyelik şu an kapalı. Verilerin bu tarayıcıda saklanıyor."));
    } else {
        let user = accountPageInfo.user;
        if (user) {
            panel.append(...accountPageProfile(user));
            accountPagePaintSync();
        } else {
            let google = accountElement("div", "account-google");
            google.id = "accountGoogle";
            panel.append(accountElement("p", "", "Giriş isteğe bağlı. Giriş yapınca kelimelerin, kartların, aramaların ve bütün ilerlemen hesabına kaydedilir. Bu tarayıcıdaki mevcut verin de hesabına aktarılır. Başka bir cihazda aynı hesapla giriş yaptığında verilerin orada da görünür."), google);
            if (accountPageInfo.testLogin) panel.appendChild(accountPageTestForm());
            accountPageGoogle(google, accountPageInfo.clientId);
        }
        accountPage.appendChild(accountPagePrivacy());
    }
}

function accountPageLoad() {
    return accountPageRun(async () => {
        syncPaused = true;
        accountPageMessage("Hesap bilgisi yükleniyor…");
        try {
            accountPageInfo = await syncWithLock(accountCheck);
        } catch (error) {
            accountPageInfo = null;
            accountPageRender(error.message, true);
            return;
        }
        accountRenderButton();
        syncPaused = !(accountPageInfo.enabled && accountPageInfo.user);
        accountPageRender(syncState() === "logged_out" && accountPageInfo.enabled ? ACCOUNT_SYNC_WARNINGS.logged_out : "");
        await syncNow();
    });
}

document.addEventListener("sync-state", () => {
    accountRenderButton();
    if (accountPage) accountPageSyncChanged();
});
window.addEventListener("storage", event => {
    if (event.key === null || event.key === "account:enabled" || event.key.startsWith("sync:")) {
        accountRenderButton();
        if (accountPage) {
            if (event.key === "sync:account" || event.key === null) {
                let user = syncReadJson("sync:account");
                if (user?.email !== accountPageInfo?.user?.email) accountPageLoad();
            } else accountPageSyncChanged();
        } else if (event.key === "account:enabled" || event.key === null) {
            syncPaused = accountAvailability()?.value !== true;
        }
    }
});
accountRenderButton();
if (accountPage) {
    document.getElementById("themeToggle")?.addEventListener("click", accountPagePaintGoogle);
    window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener?.("change", accountPagePaintGoogle);
    accountPageLoad();
} else if (accountAvailabilityStale(accountAvailability())) {
    syncPaused = true;
    accountProbe();
}
