// Öğrenme verisi, son eşitlenen yerel değerlerle karşılaştırılarak gönderilir.
const SYNC_EXACT_KEYS = [
    "savedWords", "savedTomb", "dictHistory", "dictLog", "studyLog",
    "zaman:boxes", "zaman:daily", "pekistir:known", "pekistir:stats", "gramer:progress",
    "ielts:profile", "ielts:roadmap", "ielts:results", "ielts:grammar", "ielts:levels", "ielts:writing:draft",
    "sinav:profile", "sinav:roadmap", "sinav:results", "sinav:grammar", "sinav:writing:draft"
];
const SYNC_PATTERN = /^(?:dictation:[A-Za-z0-9_:-]{1,40}:progress|notes:[A-Za-z0-9_:-]{1,40})$/;
const SYNC_MERGE_KEYS = new Set(["savedWords", "savedTomb", "studyLog", "dictLog", "dictHistory"]);
const syncOnAccountPage = Boolean(document.getElementById("accountPage"));
let syncPaused = syncOnAccountPage;
let syncPending = null;
let syncPendingOptions = null;
let syncReloadPending = false;
let syncReloadedAt = 0;

function syncBaseName(name) {
    return name.replace(/^(?:es|de):/, "");
}

function syncIsSynced(name) {
    if (typeof name !== "string" || name.length > 80) return false;
    let base = syncBaseName(name);
    return SYNC_EXACT_KEYS.includes(base) || SYNC_PATTERN.exec(base)?.[0] === base;
}

function syncRead(name) {
    try { return localStorage.getItem(name); }
    catch (error) { return null; }
}

function syncReadJson(name) {
    try { return JSON.parse(syncRead(name)); }
    catch (error) { return null; }
}

function syncEnabled() {
    return Boolean(syncReadJson("sync:account"));
}

function syncState() {
    return syncRead("sync:state");
}

function syncNotify() {
    document.dispatchEvent(new CustomEvent("sync-state"));
}

function syncSetState(state, lastChanged = false) {
    if (state === syncState() && !lastChanged) return;
    try { localStorage.setItem("sync:state", state); }
    catch (error) {}
    syncNotify();
}

function syncClearStorage(clearLearning) {
    try {
        for (let index = localStorage.length - 1; index >= 0; index--) {
            let name = localStorage.key(index);
            if (name && (name.startsWith("sync:") || (clearLearning && syncIsSynced(name)))) {
                localStorage.removeItem(name);
            }
        }
    } catch (error) {
        return false;
    }
    syncNotify();
    return true;
}

function syncClearLocal() {
    return syncClearStorage(true);
}

// Destekleyen tarayıcılarda sekmeler, istek ve oturum değişikliklerini sıraya koyar.
function syncWithLock(work) {
    return navigator.locks ? navigator.locks.request("kelime-defteri-sync", work) : Promise.resolve().then(work);
}

function syncCollect(shadow) {
    let snapshot = Object.create(null);
    let changes = Object.create(null);
    let time = Date.now();
    try {
        for (let index = 0; index < localStorage.length; index++) {
            let name = localStorage.key(index);
            if (syncIsSynced(name)) snapshot[name] = localStorage.getItem(name);
        }
    } catch (error) {
        return null;
    }
    for (let [name, raw] of Object.entries(snapshot)) {
        if (raw === null || raw === shadow[name]) continue;
        let value = raw;
        if (SYNC_MERGE_KEYS.has(syncBaseName(name))) {
            try { value = JSON.parse(raw); }
            catch (error) { continue; }
        }
        changes[name] = { value, t: time };
    }
    for (let name of Object.keys(shadow)) {
        if (syncIsSynced(name) && snapshot[name] == null) changes[name] = { deleted: true, t: time };
    }
    return { snapshot, changes };
}

function syncUpdateShadow(shadow, name, raw) {
    if (raw === null) delete shadow[name];
    else shadow[name] = raw;
}

function syncApply(data, shadow, snapshot, changes, applied) {
    let rejected = new Set(data.rejected);
    for (let [name, change] of Object.entries(changes)) {
        if (rejected.has(name) || !Object.hasOwn(data.keys, name)) {
            syncUpdateShadow(shadow, name, change.deleted ? null : snapshot[name]);
        }
    }
    for (let [name, item] of Object.entries(data.keys)) {
        if (!syncIsSynced(name) || rejected.has(name)) continue;
        let before = snapshot[name] ?? null;
        if (syncRead(name) !== before) continue;
        let raw = item.deleted ? null : typeof item.value === "string" ? item.value : JSON.stringify(item.value);
        if (raw !== before) {
            try {
                if (raw === null) localStorage.removeItem(name);
                else localStorage.setItem(name, raw);
            } catch (error) {
                throw new Error("Eşitlenen değer bu tarayıcıya yazılamadı.");
            }
            applied.push(name);
        }
        syncUpdateShadow(shadow, name, raw);
    }
}

function syncTryReload() {
    if (!syncReloadPending) return;
    let focused = document.activeElement;
    if (focused?.matches("input, textarea, select") || focused?.isContentEditable) return;

    syncReloadPending = false;
    let now = Date.now();
    try {
        let previous = Number(sessionStorage.getItem("sync:reloaded")) || syncReloadedAt;
        if (now - previous < 15000) return;
        sessionStorage.setItem("sync:reloaded", String(now));
    } catch (error) {
        if (now - syncReloadedAt < 15000) return;
    }
    syncReloadedAt = now;
    location.reload();
}

function syncCanRun(options) {
    return (!syncPaused || options.allowPaused) && syncEnabled()
        && syncState() !== "logged_out" && syncReadJson("account:enabled")?.value !== false;
}

async function syncRun(options) {
    if (!syncCanRun(options)) return;
    let account = syncRead("sync:account");
    let applied = [];
    try {
        let rev = Number(syncRead("sync:rev")) || 0;
        let shadow = Object.assign(Object.create(null), syncReadJson("sync:shadow"));
        let collected = syncCollect(shadow);
        if (!collected) {
            syncSetState("error");
            return;
        }
        let { snapshot, changes } = collected;
        if (options.changesOnly && !Object.keys(changes).length) return;

        let body = JSON.stringify({ rev, changes });
        let response = await fetch(apiUrl("/api/sync"), {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body,
            keepalive: Boolean(options.keepalive && new Blob([body]).size <= 60 * 1024)
        });
        if (account !== syncRead("sync:account")) return;
        if (!response.ok) {
            syncSetState(response.status === 401 ? "logged_out" : response.status === 413 ? "too_big" : "error");
            return;
        }
        let data = await response.json();
        if (account !== syncRead("sync:account")) return;
        // Gölgeyi değerlerle birlikte kaydet. Yazma yarıda kalırsa sonraki tur aynı revizyondan başlar.
        try { syncApply(data, shadow, snapshot, changes, applied); }
        finally { localStorage.setItem("sync:shadow", JSON.stringify(shadow)); }
        localStorage.setItem("sync:last", String(Date.now()));
        localStorage.setItem("sync:rev", String(data.rev));
        syncSetState("ok", true);
    } catch (error) {
        if (account === syncRead("sync:account")) syncSetState("error");
    } finally {
        if (applied.length) {
            document.dispatchEvent(new CustomEvent("sync-applied", { detail: applied }));
            if (!syncOnAccountPage) {
                syncReloadPending = true;
                syncTryReload();
            }
        }
    }
}

function syncNow(options = {}) {
    if (syncPending) {
        // Kilidi bekleyen bir değişiklik turu, görünür sayfa için tam tura dönüşebilir.
        if (!options.changesOnly) syncPendingOptions.changesOnly = false;
        if (options.keepalive) syncPendingOptions.keepalive = true;
        return syncPending;
    }
    if (syncCanRun(options)) {
        syncPendingOptions = { ...options };
        syncPending = syncWithLock(() => syncRun(syncPendingOptions)).catch(() => {
            if (syncCanRun(options)) syncSetState("error");
        }).finally(() => {
            syncPending = null;
            syncPendingOptions = null;
        });
    }
    return syncPending || Promise.resolve();
}

document.addEventListener("DOMContentLoaded", () => syncNow());
setInterval(() => syncNow({ changesOnly: true }), 20000);
document.addEventListener("visibilitychange", () => {
    syncTryReload();
    if (document.hidden) syncNow({ changesOnly: true, keepalive: true });
    else syncNow();
});
document.addEventListener("focusout", () => {
    if (syncReloadPending) setTimeout(syncTryReload, 0);
});
