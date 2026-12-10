from tests.support import ApiTest  # ortamı önce hazırlar

import codecs
import re

from backend.config import WEB_DIR
from backend.sync import EXACT_KEYS, PATTERN_KEYS


class AccountUiTests(ApiTest):
    def test_betik_sirasi(self):
        for path in sorted(WEB_DIR.glob("*.html")):
            with self.subTest(page=path.name):
                html = path.read_text(encoding="utf-8")
                scripts = re.findall(r'<script src="([^"]+)"', html)
                self.assertEqual(scripts[:4], [
                    "js/helpers.js", "js/lang.js", "js/sync.js", "js/account.js",
                ])

    def test_esitleme_beyaz_listesi(self):
        source = (WEB_DIR / "js" / "sync.js").read_text(encoding="utf-8")
        exact = re.search(r"const SYNC_EXACT_KEYS = \[(.*?)\];", source, re.S)
        pattern = re.search(r"const SYNC_PATTERN = /([^\r\n]+)/;", source)
        self.assertIsNotNone(exact)
        self.assertIsNotNone(pattern)
        names = re.findall(r'"([^"]+)"', exact.group(1))
        self.assertCountEqual(names, EXACT_KEYS)
        self.assertEqual(pattern.group(1), PATTERN_KEYS.pattern)

    def test_hesap_sayfasi(self):
        response = self.client.get("/hesap.html")
        try:
            self.assertEqual(response.status_code, 200)
            html = response.get_data(as_text=True)
        finally:
            response.close()
        self.assertIn('id="accountPage"', html)
        self.assertNotIn("accounts.google.com/gsi/client", html)

    def test_yeni_dosyalar_utf8_ve_crlf(self):
        for name in ("hesap.html", "js/account.js", "js/sync.js"):
            with self.subTest(file=name):
                data = (WEB_DIR / name).read_bytes()
                self.assertFalse(data.startswith(codecs.BOM_UTF8))
                decoded = data.decode("utf-8")
                self.assertIn("\r\n", decoded)
                self.assertNotRegex(decoded, r"(?<!\r)\n|\r(?!\n)")
