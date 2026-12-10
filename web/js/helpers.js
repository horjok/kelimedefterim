// Sayfalar ayrıldığı için bir id her sayfada bulunmayabilir.
// show(): element varsa yazar, yoksa sessizce geçer (script hata verip durmaz).
function show(id, value) {
    let element = document.getElementById(id);
    if (element) {
        element.textContent = value;
    }
}


// ===== Erişilebilirlik ortakları (WCAG 2.2 AA) =====

// Sekme kalıbı (WAI-ARIA APG): seçili sekmeye Tab ile gelinir, diğerlerine ← → Home End ile.
// Kullanım: sekmeyi seçen kod aria-selected'ı yazdıktan sonra tabsRove(liste) çağırır;
// başlangıçta bir kez tabsKeyboard(liste, sekme => aç(sekme)). Sınav, IELTS ve Video modları kullanır.
function tabsRove(list) {
    for (let tab of list.querySelectorAll('[role="tab"]')) {
        tab.tabIndex = tab.getAttribute("aria-selected") === "true" ? 0 : -1;
    }
}

function tabsKeyboard(list, activate) {
    list.addEventListener("keydown", function (event) {
        let tabs = [...list.querySelectorAll('[role="tab"]')].filter((tab) => !tab.hidden);
        let index = tabs.indexOf(document.activeElement);
        if (index < 0) {
            return;
        }
        let next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 }[event.key];
        if (next === undefined) {
            return;
        }
        event.preventDefault();
        let tab = tabs[(next + tabs.length) % tabs.length];  // sondan sonra başa döner
        activate(tab);
        tabsRove(list);
        tab.focus();
    });
}

// Telefonda yana kayan sekme şeridi: seçili sekme ortaya gelir, gizli sekme olan kenar solar
// (data-more="left|right", CSS .ielts-tabs[data-more] mask-image)
function tabsIntoView(list, tab) {
    if (list.scrollWidth > list.clientWidth) {
        let box = list.getBoundingClientRect();
        let rect = tab.getBoundingClientRect();
        list.scrollLeft += (rect.left - box.left) - (box.width - rect.width) / 2;
    }
    tabsEdges(list);
}

function tabsEdges(list) {
    let more = [];
    if (list.scrollLeft > 2) {
        more.push("left");
    }
    if (list.scrollLeft + list.clientWidth < list.scrollWidth - 2) {
        more.push("right");
    }
    list.dataset.more = more.join(" ");
}

function tabsWatchEdges(list) {
    list.addEventListener("scroll", function () { tabsEdges(list); }, { passive: true });
    window.addEventListener("resize", function () { tabsEdges(list); });
    tabsEdges(list);
}

// "İçeriğe atla" (WCAG 2.4.1; her sayfada <body>'nin ilk öğesi a.skip-link): odak sayfanın görünen ilk h2 başlığına taşınır.
// Bağlantı adresi değiştirilmez: IELTS, Sınav ve Gramer sayfaları açık sekmeyi/konuyu adresteki #… ile tutar.
document.addEventListener("click", function (event) {
    let link = event.target instanceof Element ? event.target.closest(".skip-link") : null;
    let main = document.querySelector("main");
    if (!link || !main) {
        return;
    }
    event.preventDefault();
    let target = [...main.querySelectorAll("h2")].find((heading) => heading.getClientRects().length > 0) || main;
    if (!target.hasAttribute("tabindex")) {
        target.tabIndex = -1;
    }
    target.focus();
});


// ===== Uygulama olarak kurulma (PWA / Android TWA) =====
// Service worker yalnızca güvenli bağlamda (https ya da localhost) çalışır; kayıt başarısız olursa sayfa yine çalışır.
// Dosya kökten sunulur (/sw.js) ki kapsamı bütün site olsun. Bkz. web/sw.js ve web/manifest.webmanifest.
if ("serviceWorker" in navigator && window.isSecureContext) {
    window.addEventListener("load", function () {
        navigator.serviceWorker.register("/sw.js").catch(function (problem) {
            console.warn("Service worker kaydedilemedi:", problem);
        });
    });
}

// Tema tercihi bütün dillerde ortaktır. Seçilmemişse ("system") CSS medya sorgusu sistemi izler.
function themeRead() {
    try { let value = localStorage.getItem("theme"); return ["light", "dark", "system"].includes(value) ? value : "system"; }
    catch (error) { return "system"; }
}
function themeApply(value) {
    if (value === "light" || value === "dark") document.documentElement.dataset.theme = value;
    else delete document.documentElement.dataset.theme;
    document.querySelectorAll('meta[name="theme-color"]').forEach(function (meta) {
        let dark = meta.media.includes("dark");
        meta.content = value === "system" ? (dark ? "#101524" : "#4F46E5") : (value === "dark" ? "#101524" : "#4F46E5");
    });
}
// O an görünen tema: seçilmişse o, seçilmemişse sistemin tercihi
function themeEffective() {
    let value = themeRead();
    if (value === "light" || value === "dark") return value;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
// Menünün altındaki simge düğmesi: basınca açık ↔ karanlık. Simge geçilecek temayı gösterir (ay → karanlığa, güneş → açığa).
function themePaintToggle(button) {
    let dark = themeEffective() === "dark";
    let label = dark ? "Açık temaya geç" : "Karanlık temaya geç";
    button.dataset.icon = dark ? "sun" : "moon";
    button.setAttribute("aria-label", label);
    button.title = label;
}
function themeRenderToggle() {
    let sidebar = document.querySelector(".sidebar");
    if (!sidebar) return;
    let button = document.createElement("button");
    button.type = "button"; button.id = "themeToggle"; button.className = "theme-toggle";
    button.addEventListener("click", function () {
        let next = themeEffective() === "dark" ? "light" : "dark";
        try { localStorage.setItem("theme", next); } catch (error) {}
        themeApply(next);
        themePaintToggle(button);
    });
    let foot = document.createElement("div");
    foot.className = "sidebar-foot";
    foot.appendChild(button);
    sidebar.appendChild(foot);
    themeApply(themeRead());
    themePaintToggle(button);
    // Tema seçilmemişse (sistem) işletim sistemi değişince simge de değişsin
    if (window.matchMedia) {
        let query = window.matchMedia("(prefers-color-scheme: dark)");
        let repaint = function () { if (themeRead() === "system") themePaintToggle(button); };
        if (query.addEventListener) query.addEventListener("change", repaint);
        else if (query.addListener) query.addListener(repaint);
    }
}
themeRenderToggle();
