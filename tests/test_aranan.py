"""Sözlük arama geçmişi ve Pekiştir'deki yerel kaynak."""

from tests.support import ApiTest  # support her zaman önce (ortamı hazırlar)

from backend.config import ROOT, WEB_DIR


class SearchHistoryTests(ApiTest):
    def test_sozlukte_butun_aramalar_bolumu_var(self):
        response = self.client.get("/sozluk.html")
        try:
            self.assertEqual(response.status_code, 200)
            html = response.get_data(as_text=True)
        finally:
            response.close()
        self.assertIn('id="dictAll"', html)
        self.assertIn('id="dictHistory"', html)

    def test_pekistirde_aradiklarim_defterimden_sonra_gelir(self):
        response = self.client.get("/pekistir.html")
        try:
            self.assertEqual(response.status_code, 200)
            html = response.get_data(as_text=True)
        finally:
            response.close()
        self.assertRegex(html, r'data-level="defter"[^>]*>Defterim</button>\s*'
                               r'<button[^>]*data-level="aradiklarim"[^>]*>Aradıklarım</button>')

    def test_arama_gecmisi_dile_ozel_ve_sinirli(self):
        code = (WEB_DIR / "js" / "sozluk.js").read_text(encoding="utf-8")
        self.assertRegex(code, r'localStorage\.getItem\(langKey\("dictLog"\)\)')
        self.assertRegex(code, r'localStorage\.setItem\(langKey\("dictLog"\),')
        self.assertRegex(code, r'\bconst DICT_LOG_MAX\s*=\s*2000\b')

    def test_utf8_bomsuz(self):
        paths = (
            WEB_DIR / "sozluk.html", WEB_DIR / "pekistir.html", WEB_DIR / "css" / "style.css",
            WEB_DIR / "js" / "sozluk.js", WEB_DIR / "js" / "pekistir.js", ROOT / "tests" / "test_aranan.py",
        )
        for path in paths:
            with self.subTest(path=path.name):
                data = path.read_bytes()
                self.assertFalse(data.startswith(b"\xef\xbb\xbf"))
                data.decode("utf-8")
