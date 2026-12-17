// Kelime Defteri service worker'ı (uygulama olarak kurulabilmek ve Android TWA için).
// Strateji: önce ağ, ağ yoksa önbellek. Böylece çevrimiçiyken hep en yeni kod gelir,
// çevrimdışıyken daha önce açılmış sayfalar yine açılır.
// /api/* istekleri asla önbelleğe alınmaz (transkript, çeviri, Gemini yanıtları sunucuda saklanıyor).
// Kodu değiştirince sürümü artırmak gerekmez; önbelleğin biçimi değişirse CACHE adını değiştir.

const CACHE = "kd-shell-v1";

// Kurulumda alınan kabuk dosyaları; diğer dosyalar ilk açılışta önbelleğe girer.
const SHELL = [
    "/",
    "/index.html",
    "/kartlar.html",
    "/kelimeler.html",
    "/pekistir.html",
    "/kitaplik.html",
    "/video.html",
    "/sozluk.html",
    "/gramer.html",
    "/deyimler.html",
    "/ielts.html",
    "/sinav.html",
    "/hesap.html",
    "/css/style.css",
    "/js/helpers.js",
    "/js/lang.js",
    "/js/sync.js",
    "/js/account.js",
    "/manifest.webmanifest",
    "/icons/icon-192.png",
    "/icons/icon-512.png",
];

self.addEventListener("install", function (event) {
    // Tek bir dosya alınamazsa (ör. şifre sorulduğu için 401) kurulum bozulmasın: dosyaları tek tek dene.
    event.waitUntil(
        caches.open(CACHE).then(function (cache) {
            return Promise.all(SHELL.map(function (url) {
                return fetch(url, { credentials: "same-origin" }).then(function (response) {
                    if (response.ok) {
                        return cache.put(url, response);
                    }
                }).catch(function () {});
            }));
        }).then(function () {
            return self.skipWaiting();
        })
    );
});

self.addEventListener("activate", function (event) {
    // Eski adlı önbellekleri sil
    event.waitUntil(
        caches.keys().then(function (names) {
            return Promise.all(names.filter(function (name) {
                return name.startsWith("kd-") && name !== CACHE;
            }).map(function (name) {
                return caches.delete(name);
            }));
        }).then(function () {
            return self.clients.claim();
        })
    );
});

function isCacheable(request, url) {
    return request.method === "GET"
        && url.origin === self.location.origin
        && !url.pathname.startsWith("/api/")
        && !url.pathname.startsWith("/.well-known/");
}

self.addEventListener("fetch", function (event) {
    let request = event.request;
    let url = new URL(request.url);
    if (!isCacheable(request, url)) {
        return;  // API, başka siteler (YouTube, fontlar) ve POST istekleri tarayıcıya kalır
    }
    event.respondWith(
        fetch(request).then(function (response) {
            if (response.ok && response.type === "basic") {
                let copy = response.clone();
                caches.open(CACHE).then(function (cache) {
                    cache.put(request, copy);
                });
            }
            return response;
        }).catch(function () {
            // Çevrimdışı: aynı adres, yoksa (?lang= gibi eklerle açılan) aynı sayfa
            return caches.match(request).then(function (cached) {
                return cached || caches.match(request, { ignoreSearch: true });
            }).then(function (cached) {
                return cached || Response.error();
            });
        })
    );
});
