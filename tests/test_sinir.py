"""İstek sınırı (backend/ratelimit.py): ziyaretçi başına pencere sayacı, günlük Gemini bütçesi, Redis yolu,
sayaç deposu bozukken isteğin geçmesi, Vercel'de IP başlığı. Sınır yerelde varsayılan olarak kapalıdır;
testler açıp küçük sayılarla dener."""

from unittest import mock

from tests.support import NET, ApiTest

import unittest

from backend import app as app_module, ratelimit, storage


class RateLimitTests(ApiTest):
    def setUp(self):
        super().setUp()
        ratelimit.reset_memory()
        self.patches = [mock.patch.object(ratelimit, "ENABLED", True)]
        for patch in self.patches:
            patch.start()

    def tearDown(self):
        for patch in self.patches:
            patch.stop()
        ratelimit.reset_memory()
        super().tearDown()

    def limit(self, group, rules):
        patch = mock.patch.dict(ratelimit.GROUP_LIMITS, {group: rules})
        patch.start()
        self.patches.append(patch)

    def test_yerelde_varsayilan_kapali(self):
        self.assertFalse(ratelimit.env_flag("RATE_LIMIT", False))       # VERCEL yok: kapalı
        self.assertTrue(ratelimit.env_flag("RATE_LIMIT", True))
        with mock.patch.dict("os.environ", {"RATE_LIMIT": "0"}):
            self.assertFalse(ratelimit.env_flag("RATE_LIMIT", True))   # Vercel'de bile kapatılabilir
        with mock.patch.dict("os.environ", {"GEMINI_DAILY_LIMIT": "abc"}):
            self.assertEqual(ratelimit.env_int("GEMINI_DAILY_LIMIT", 500), 500)

    def test_gruplar(self):
        group = lambda method, path, args=None, body=None: ratelimit.group_of(method, path, args or {}, body)
        self.assertEqual(group("POST", "/api/ielts/reading"), "ai")
        self.assertEqual(group("POST", "/api/exam/writing-review"), "ai")
        self.assertEqual(group("POST", "/api/lesson/quiz"), "ai")
        self.assertEqual(group("GET", "/api/lesson", {"fresh": "1"}), "ai")
        self.assertEqual(group("GET", "/api/lesson"), "ai-cached")
        self.assertEqual(group("POST", "/api/tenses", body={"sentence": "I eat.", "ai": True}), "ai")
        self.assertIsNone(group("POST", "/api/tenses", body={"sentence": "I eat."}))   # kural yolu ucuz
        self.assertEqual(group("GET", "/api/synonyms"), "ai-cached")
        self.assertEqual(group("GET", "/api/translate"), "net")
        self.assertIsNone(group("GET", "/api/ielts/sets"))               # okuma: ucuz
        self.assertIsNone(group("GET", "/api/syllables"))
        self.assertIsNone(group("GET", "/api/languages"))

    def test_sinir_asilinca_429(self):
        self.limit("net", [(600, 3)])
        for number in range(3):
            self.get("/api/translate", text=f"Sınır cümlesi {number}")
        response = self.client.get("/api/translate", query_string={"text": "Sınır cümlesi 3"})
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.get_json()["code"], "rate_limited")
        self.assertIn("dakika sonra", response.get_json()["error"])
        self.assertTrue(1 <= int(response.headers["Retry-After"]) <= 600)
        # başka ziyaretçi etkilenmez; sınırsız uçlar da çalışır
        other = self.client.get("/api/translate", query_string={"text": "Başka biri"}, environ_base={"REMOTE_ADDR": "10.0.0.9"})
        self.assertEqual(other.status_code, 200)
        self.get("/api/languages")

    def test_pencere_bitince_sayac_sifirlanir(self):
        self.limit("net", [(600, 1)])
        self.assertIsNone(ratelimit.check("net", "1.2.3.4", now=1000.0))
        self.assertEqual(ratelimit.check("net", "1.2.3.4", now=1001.0), 199)   # 1200'de yeni pencere
        self.assertIsNone(ratelimit.check("net", "1.2.3.4", now=1200.0))

    def test_gunluk_pencere_de_sayilir(self):
        self.limit("ai", [(600, 100), (86400, 2)])
        self.assertIsNone(ratelimit.check("ai", "5.6.7.8", now=10.0))
        self.assertIsNone(ratelimit.check("ai", "5.6.7.8", now=700.0))         # 10 dk penceresi yeni, gün aynı
        self.assertGreater(ratelimit.check("ai", "5.6.7.8", now=1400.0), 600)

    def test_gunluk_gemini_butcesi(self):
        with mock.patch.object(ratelimit, "DAILY_GEMINI", 2):
            self.post("/api/lesson/quiz", {"topic": "present-simple"})
            self.post("/api/lesson/quiz", {"topic": "present-simple"})
            asked = len(NET.gemini_prompts)
            data = self.post("/api/lesson/quiz", {"topic": "present-simple"}, 503)
            self.assertEqual(data["code"], "daily_limit")
            self.assertEqual(len(NET.gemini_prompts), asked)                   # Gemini'ye gidilmedi

    def test_redis_sayaci(self):
        store = {}
        sent = []

        def fake_redis(*commands):
            sent.append(commands)
            replies = []
            for command in commands:
                if command[0] == "INCR":
                    store[command[1]] = store.get(command[1], 0) + 1
                    replies.append(store[command[1]])
                else:
                    replies.append(1)
            return replies

        self.limit("net", [(600, 2)])
        with mock.patch.object(storage, "USE_REDIS", True), mock.patch.object(storage, "redis", fake_redis):
            self.assertIsNone(ratelimit.check("net", "9.9.9.9", now=0.0))
            self.assertIsNone(ratelimit.check("net", "9.9.9.9", now=1.0))
            self.assertEqual(ratelimit.check("net", "9.9.9.9", now=2.0), 598)
        key = sent[0][0][1]
        self.assertTrue(key.startswith("kd:rl:net:"))
        self.assertNotIn("9.9.9.9", key)                                         # IP depoya yazılmaz
        self.assertEqual(sent[0][1], ["EXPIRE", key, 660])

    def test_sayac_deposu_bozuksa_istek_gecer(self):
        def broken(*_commands):
            raise OSError("bağlantı yok")
        self.limit("net", [(600, 0)])
        with mock.patch.object(storage, "USE_REDIS", True), mock.patch.object(storage, "redis", broken), \
                self.assertLogs("kelime-defteri", "WARNING") as logs:
            self.assertIsNone(ratelimit.check("net", "1.1.1.1"))
            self.assertTrue(ratelimit.spend_gemini())
        self.assertEqual(len(logs.records), 2)                                   # durum günlüğe düştü

    def test_vercelde_ip_basligi(self):
        self.limit("net", [(600, 1)])
        with mock.patch.object(app_module, "ON_VERCEL", True), mock.patch.object(app_module, "APP_PUBLIC", True):
            first = {"x-vercel-forwarded-for": "203.0.113.5"}
            self.assertEqual(self.client.get("/api/translate", query_string={"text": "Bir"}, headers=first).status_code, 200)
            self.assertEqual(self.client.get("/api/translate", query_string={"text": "İki"}, headers=first).status_code, 429)
            second = {"x-vercel-forwarded-for": "203.0.113.6"}
            self.assertEqual(self.client.get("/api/translate", query_string={"text": "Üç"}, headers=second).status_code, 200)
        # yerelde başlığa güvenilmez: başlık değişse de aynı bağlantı adresi sayılır
        self.client.get("/api/translate", query_string={"text": "Dört"}, headers={"x-forwarded-for": "198.51.100.1"})
        self.assertEqual(self.client.get("/api/translate", query_string={"text": "Beş"},
                                         headers={"x-forwarded-for": "198.51.100.2"}).status_code, 429)

    def test_muafiyet_anahtari(self):
        key = "deneme-anahtari-1234567890"
        self.limit("net", [(600, 1)])
        with mock.patch.object(ratelimit, "PASS_KEY", key):
            self.assertEqual(self.get("/api/pass"), {"configured": True, "exempt": False})
            wrong = self.client.post("/api/pass", json={"key": "yanlis-anahtar-0000000"})
            self.assertEqual(wrong.status_code, 403)
            self.assertIsNone(self.client.get_cookie(ratelimit.PASS_COOKIE))
            right = self.client.post("/api/pass", json={"key": key})
            self.assertEqual(right.status_code, 200)
            cookie = self.client.get_cookie(ratelimit.PASS_COOKIE)
            self.assertIsNotNone(cookie)
            self.assertNotIn(key, cookie.value)                                 # anahtarın kendisi çereze yazılmaz
            self.assertIn("HttpOnly", right.headers["Set-Cookie"])
            for number in range(3):                                             # sınır 1 ama muaf
                self.get("/api/translate", text=f"Muaf cümle {number}")
            self.assertTrue(self.get("/api/pass")["exempt"])
            with mock.patch.object(ratelimit, "DAILY_GEMINI", 1):
                self.post("/api/lesson/quiz", {"topic": "present-simple"})
                self.post("/api/lesson/quiz", {"topic": "present-simple"})     # bütçeye takılmaz
            self.assertEqual(self.client.delete("/api/pass").status_code, 200)
            self.assertIsNone(self.client.get_cookie(ratelimit.PASS_COOKIE))
            self.client.get("/api/translate", query_string={"text": "Muafsız bir"})
            self.assertEqual(self.client.get("/api/translate", query_string={"text": "Muafsız iki"}).status_code, 429)

    def test_muafiyet_denemeleri_sinirli_ve_anahtarsiz_kapali(self):
        self.assertEqual(self.client.post("/api/pass", json={"key": "x" * 20}).status_code, 404)
        self.assertFalse(self.get("/api/pass")["configured"])
        ratelimit.reset_memory()                                                 # yukarıdaki deneme de sayıldı
        self.limit("pass", [(600, 2)])
        with mock.patch.object(ratelimit, "PASS_KEY", "deneme-anahtari-1234567890"):
            for _ in range(2):
                self.assertEqual(self.client.post("/api/pass", json={"key": "y" * 20}).status_code, 403)
            self.assertEqual(self.client.post("/api/pass", json={"key": "y" * 20}).status_code, 429)
        self.assertFalse(ratelimit.cookie_ok("sahte"))
        with mock.patch.dict("os.environ", {"RATE_LIMIT_PASS": "kisa"}), self.assertLogs("kelime-defteri", "WARNING"):
            self.assertEqual(ratelimit.load_pass_key(), "")


if __name__ == "__main__":
    unittest.main()
