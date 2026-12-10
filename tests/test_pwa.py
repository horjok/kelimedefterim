"""Uygulama olarak kurulma (PWA) ve Android TWA: bildirim, service worker, simgeler, assetlinks.json."""

from tests.support import ApiTest, app_module  # support her zaman önce (ortamı hazırlar)

import re
import unittest

from backend.config import WEB_DIR

PAGES = sorted(path.name for path in WEB_DIR.glob("*.html"))
HIDDEN_PAGES = {"anahtar.html"}  # menüde olmayan site sahibi sayfası: çevrimdışı kabuğa girmez (ağ olmadan işe yaramaz)
PRINT_A = ":".join(["AB"] * 32)
PRINT_B = ":".join(["0f"] * 32)  # küçük harfle verilse de büyük harfe çevrilir


class ManifestTests(ApiTest):
    def test_bildirim_sunulur(self):
        response = self.client.get("/manifest.webmanifest")
        try:
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.mimetype, "application/manifest+json")
            data = response.get_json(force=True)
        finally:
            response.close()
        self.assertEqual(data["name"], "Kelime Defteri")
        self.assertEqual(data["start_url"], "/")
        self.assertEqual(data["display"], "standalone")
        self.assertEqual(data["theme_color"], "#4F46E5")
        self.assertEqual(data["background_color"], "#EEF2FF")
        # renkler style.css paletinden
        css = (WEB_DIR / "css" / "style.css").read_text(encoding="utf-8")
        self.assertIn("--primary: #4F46E5;", css)
        self.assertIn("--ground: #EEF2FF;", css)

    def test_karanlik_paleti(self):
        css = (WEB_DIR / "css" / "style.css").read_text(encoding="utf-8")
        self.assertIn(':root[data-theme="dark"]', css)
        self.assertIn('@media (prefers-color-scheme: dark)', css)
        self.assertIn(':root:not([data-theme="light"])', css)
        self.assertIn('--ground: #101524;', css)

    def test_simgeler(self):
        response = self.client.get("/manifest.webmanifest")  # static_json kullanılmaz: tür application/manifest+json
        data = response.get_json(force=True)
        response.close()
        purposes = {(icon["sizes"], icon.get("purpose", "any")) for icon in data["icons"]}
        self.assertEqual(purposes, {("192x192", "any"), ("512x512", "any"), ("512x512", "maskable")})
        for icon in data["icons"]:
            response = self.client.get(icon["src"])
            try:
                self.assertEqual(response.status_code, 200, icon["src"])
                body = response.get_data()
            finally:
                response.close()
            self.assertTrue(body.startswith(b"\x89PNG\r\n\x1a\n"), icon["src"])
            width, height = int.from_bytes(body[16:20], "big"), int.from_bytes(body[20:24], "big")
            self.assertEqual(f"{width}x{height}", icon["sizes"], icon["src"])

    def test_her_sayfada_bildirim_ve_tema_rengi(self):
        self.assertEqual(len(PAGES), 12)
        for page in PAGES:
            html = (WEB_DIR / page).read_text(encoding="utf-8")
            head = html.split("</head>")[0]
            self.assertRegex(head, r'<link rel="manifest" href="manifest\.webmanifest" crossorigin="use-credentials">', page)
            self.assertIn('<meta name="theme-color" content="#4F46E5" media="(prefers-color-scheme: light)">', head, page)
            self.assertIn('<meta name="theme-color" content="#101524" media="(prefers-color-scheme: dark)">', head, page)
            self.assertEqual(len(re.findall(r'<meta name="theme-color"', head)), 2, page)
            self.assertLess(head.index('localStorage.getItem("theme")'), head.index('href="css/style.css"'), page)
            # service worker kaydı helpers.js içinde: her sayfada ilk yüklenen betik o olmalı
            scripts = re.findall(r'<script src="([^"]+)"', html)
            self.assertEqual(scripts[0], "js/helpers.js", page)


class ServiceWorkerTests(ApiTest):
    def test_kokten_sunulur(self):
        response = self.client.get("/sw.js")
        try:
            self.assertEqual(response.status_code, 200)
            self.assertIn("javascript", response.mimetype)
            code = response.get_data(as_text=True)
        finally:
            response.close()
        self.assertIn('addEventListener("fetch"', code)
        # /api/* önbelleğe alınmaz
        self.assertIn('!url.pathname.startsWith("/api/")', code)

    def test_kabuk_dosyalari_var(self):
        code = (WEB_DIR / "sw.js").read_text(encoding="utf-8")
        shell = re.search(r"const SHELL = \[(.*?)\];", code, re.S).group(1)
        for url in re.findall(r'"([^"]+)"', shell):
            response = self.client.get(url)
            self.assertEqual(response.status_code, 200, url)
            response.close()
            self.assertFalse(url.startswith("/api/"), url)
        for page in PAGES:
            if page not in HIDDEN_PAGES:
                self.assertIn(f'"/{page}"', shell, page)

    def test_kayit_helpers_icinde(self):
        code = (WEB_DIR / "js" / "helpers.js").read_text(encoding="utf-8")
        self.assertIn('navigator.serviceWorker.register("/sw.js")', code)


class AssetLinksTests(ApiTest):
    def setUp(self):
        super().setUp()
        self.saved = (app_module.TWA_PACKAGE_NAME, app_module.TWA_SHA256_FINGERPRINTS,
                      app_module.APP_PASSWORD, app_module.ON_VERCEL, app_module.APP_PUBLIC)

    def tearDown(self):
        (app_module.TWA_PACKAGE_NAME, app_module.TWA_SHA256_FINGERPRINTS,
         app_module.APP_PASSWORD, app_module.ON_VERCEL, app_module.APP_PUBLIC) = self.saved
        super().tearDown()

    def test_parmak_izi_yoksa_404(self):
        app_module.TWA_SHA256_FINGERPRINTS = ""
        self.assertEqual(self.client.get("/.well-known/assetlinks.json").status_code, 404)
        app_module.TWA_SHA256_FINGERPRINTS = "bozuk, AB:CD"
        self.assertEqual(self.client.get("/.well-known/assetlinks.json").status_code, 404)

    def test_paket_ve_parmak_izi(self):
        app_module.TWA_SHA256_FINGERPRINTS = f" {PRINT_A} , {PRINT_B},bozuk"
        response = self.client.get("/.well-known/assetlinks.json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.mimetype, "application/json")
        data = response.get_json()
        self.assertEqual(data, [{
            "relation": ["delegate_permission/common.handle_all_urls"],
            "target": {
                "namespace": "android_app",
                "package_name": "app.vercel.kelimedefterim_seven.twa",
                "sha256_cert_fingerprints": [PRINT_A, PRINT_B.upper()],
            },
        }])

    def test_sifre_istemez(self):
        app_module.TWA_SHA256_FINGERPRINTS = PRINT_A
        app_module.APP_PASSWORD = "gizli-test"
        self.assertEqual(self.client.get("/.well-known/assetlinks.json").status_code, 200)
        for path in ("/manifest.webmanifest", "/icons/icon-512.png", "/icons/icon-maskable-512.png"):
            response = self.client.get(path)
            self.assertEqual(response.status_code, 200, path)
            response.close()
        # geri kalan her şey yine şifreli
        for path in ("/", "/sw.js", "/index.html", "/api/languages", "/icons/../index.html"):
            self.assertEqual(self.client.get(path).status_code, 401, path)
        # Vercel'de şifre unutulduysa da yalnızca bu adresler açık
        app_module.APP_PASSWORD, app_module.ON_VERCEL, app_module.APP_PUBLIC = "", True, False
        self.assertEqual(self.client.get("/.well-known/assetlinks.json").status_code, 200)
        self.assertEqual(self.client.get("/").status_code, 503)

    def test_diger_gizli_dosyalar_kapali(self):
        app_module.TWA_SHA256_FINGERPRINTS = PRINT_A
        for path in ("/.well-known/other.json", "/.well-known/assetlinks.json.bak", "/.git/config",
                     "/.vscode/settings.json", "/data/.gizli.json", "/.env.local"):
            self.assertEqual(self.client.get(path).status_code, 404, path)
        # web/ içinde gerçekten var olan gizli klasör de sunulmaz
        hidden = WEB_DIR / ".gizli-test"
        hidden.mkdir(exist_ok=True)
        try:
            (hidden / "x.json").write_text("{}", encoding="utf-8")
            self.assertEqual(self.client.get("/.gizli-test/x.json").status_code, 404)
        finally:
            (hidden / "x.json").unlink(missing_ok=True)
            hidden.rmdir()


if __name__ == "__main__":
    unittest.main()
