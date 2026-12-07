"""Sınav bölümü (backend/exams.py, /api/exam/*): Almancada dijital TestDaF, İspanyolcada DELE (B1, B2, C1).
Okuma, dinleme, yazma görevi ve değerlendirmesi, konuşma görevleri, kayıtlı setler, dil kapıları, Gemini hataları."""

from tests.support import NET, ApiTest

import unittest

ESSAY_DE = ("Viele Studierende suchen heute lange nach einer Wohnung, weil die Mieten in den Städten stark steigen. "
            "Ich bin der Meinung, dass die Hochschulen mehr Wohnheime bauen sollten. Erstens sparen die Studierenden "
            "Geld, zweitens haben sie mehr Zeit für das Studium. Allerdings muss man auch an die Lage denken.")
ESSAY_ES = ("Hola, Marta: te escribo porque el sábado pasado fui a la fiesta del barrio y me acordé mucho de ti. "
            "Había música en la plaza, comida de muchos países y un concurso de baile. Creo que te habría gustado mucho. "
            "Si quieres, el año que viene podemos ir juntas. Un abrazo fuerte.")


class ReadingTests(ApiTest):
    def test_almanca_okuma_seti(self):
        data = self.post("/api/exam/reading", {"level": "TDN5"}, lang="de")
        self.assertEqual(data["exam"], "TestDaF")
        self.assertEqual(data["level"], "TDN5")
        self.assertEqual(len(data["paragraphs"]), 4)
        self.assertEqual(len(data["questions"]), 10)                  # metinde geçmeyen boşluk cevabı atıldı
        self.assertEqual({q["type"] for q in data["questions"]}, {"choice", "gap"})
        self.assertTrue(all(q["task"] for q in data["questions"]))   # görev türü etiketi
        self.assertIn(["richtig", "falsch", "Text sagt dazu nichts"], [q.get("options") for q in data["questions"]])
        model, prompt, system = NET.gemini_prompts[0]
        self.assertIn("digital TestDaF, Prüfungsteil Lesen", prompt)
        self.assertIn("TestDaF", system)                              # TestDaF eğitmeni personası
        self.assertIsNotNone(self.cached(f"de/exam/reading/{data['id']}.json"))
        # kayıtlı setler ve tek set
        sets = self.get("/api/exam/sets", kind="reading", lang="de")["sets"]
        self.assertIn(data["id"], [item["id"] for item in sets])
        again = self.get("/api/exam/set", kind="reading", id=data["id"], lang="de")
        self.assertEqual(again["questions"], data["questions"])
        self.get("/api/exam/set", 404, kind="reading", id="../gizli", lang="de")
        self.get("/api/exam/set", 404, kind="reading", id=data["id"], lang="es")   # başka dilin klasörü

    def test_ispanyolca_okuma_ve_gecersiz_seviye(self):
        data = self.post("/api/exam/reading", {"level": "A1"}, lang="es")
        self.assertEqual(data["exam"], "DELE")
        self.assertEqual(data["level"], "B2")                         # geçersiz seviye varsayılana çekilir
        self.assertIn(["verdadero", "falso", "el texto no lo dice"], [q.get("options") for q in data["questions"]])
        self.assertIn("DELE B2, prueba de Comprensión de lectura", NET.gemini_prompts[0][1])
        self.assertIsNotNone(self.cached(f"es/exam/reading/{data['id']}.json"))
        self.get("/api/exam/sets", kind="bilinmiyor", lang="es")      # bilinmeyen tür: boş liste, hata değil


class ListeningTests(ApiTest):
    def test_almanca_dinleme(self):
        data = self.post("/api/exam/listening", {"url": "deTestVid03", "level": "TDN3"}, lang="de")
        self.assertEqual(data["videoId"], "deTestVid03")
        self.assertEqual(len(data["questions"]), 8)                   # olmayan satıra bağlı soru atıldı
        first = data["questions"][0]
        self.assertEqual((first["line"], first["start"]), (0, 0.0))
        self.assertIn(first["answer"], first["heard"])
        self.assertIn("Prüfungsteil Hören", NET.gemini_prompts[0][1])
        videos = self.get("/api/exam/videos", lang="de")["videos"]
        self.assertIn("deTestVid03", [video["videoId"] for video in videos])
        self.assertNotIn("deTestVid03", [video["videoId"] for video in self.get("/api/exam/videos", lang="es")["videos"]])

    def test_ispanyolca_dinleme_ve_kisa_video(self):
        data = self.post("/api/exam/listening", {"url": "esTestVid02", "level": "C1"}, lang="es")
        self.assertEqual((data["exam"], data["level"]), ("DELE", "C1"))
        self.assertIn("DELE C1, prueba de Comprensión auditiva", NET.gemini_prompts[0][1])
        self.assertEqual(self.post("/api/exam/listening", {"url": "deTestVid01"}, 400, lang="de")["code"], "too_short")
        self.assertEqual(self.post("/api/exam/listening", {"url": "bu bir link değil"}, 400, lang="de")["code"], "bad_request")
        for link in ("https://[", "http://["):     # ayrıştırılamayan link 500 değil 400
            self.assertEqual(self.post("/api/exam/listening", {"url": link}, 400, lang="de")["code"], "bad_request")
            self.assertEqual(self.post("/api/ielts/listening", {"url": link}, 400)["code"], "bad_request")


class WritingTests(ApiTest):
    def test_testdaf_gorevleri(self):
        first = self.post("/api/exam/writing-task", {"level": "TDN4", "task": 1}, lang="de")
        self.assertEqual((first["min"], first["max"]), (200, 0))
        self.assertNotIn("chart", first)
        second = self.post("/api/exam/writing-task", {"level": "TDN4", "task": 2}, lang="de")
        self.assertEqual((second["min"], second["max"]), (100, 150))
        self.assertGreaterEqual(len(second["source"].split()), 40)    # okuma metni + grafik → özet
        self.assertEqual(second["chart"]["labels"], ["2015", "2020", "2025"])
        self.assertEqual(self.post("/api/exam/writing-task", {"task": 3}, 400, lang="de")["code"], "bad_request")

    def test_dele_kelime_sinirlari_seviyeye_gore(self):
        b1 = self.post("/api/exam/writing-task", {"level": "B1", "task": 1}, lang="es")
        self.assertEqual((b1["min"], b1["max"]), (100, 120))
        c1 = self.post("/api/exam/writing-task", {"level": "C1", "task": 1}, lang="es")
        self.assertEqual((c1["min"], c1["max"]), (220, 250))
        self.assertTrue(c1["source"])                                 # C1 tarea 1: kaynak metin

    def test_testdaf_degerlendirme(self):
        result = self.post("/api/exam/writing-review",
                           {"level": "TDN4", "task": 1, "prompt": "Wohnen im Studium", "essay": ESSAY_DE}, lang="de")
        self.assertEqual(set(result["criteria"]), {"task", "structure", "language"})
        self.assertEqual(result["scale"], 20)
        self.assertEqual((result["estimate"], result["tdn"]), (12, "TDN 4"))   # (15 + 10 + 11) / 3 = 12
        self.assertEqual(len(result["corrections"]), 1)               # metinde geçmeyen alıntı atıldı
        self.assertIn("<<<ANSWER", NET.gemini_prompts[0][1])

    def test_dele_degerlendirme_ve_kisa_metin(self):
        result = self.post("/api/exam/writing-review", {"level": "B1", "task": 1, "essay": ESSAY_ES}, lang="es")
        self.assertEqual(set(result["criteria"]), {"task", "coherence", "accuracy", "range"})
        self.assertEqual((result["scale"], result["estimate"]), (25, 13))     # (18 + 12 + 13 + 12) / 4 = 13,75
        self.assertNotIn("tdn", result)
        short = self.post("/api/exam/writing-review", {"level": "B1", "task": 1, "essay": "Hola Marta."}, 400, lang="es")
        self.assertEqual(short["code"], "too_short")
        self.assertEqual(len(NET.gemini_prompts), 1)                  # kısa metin Gemini'ye gönderilmez


class SpeakingTests(ApiTest):
    def test_testdaf_yedi_gorev(self):
        data = self.post("/api/exam/speaking", {}, lang="de")
        self.assertEqual(data["level"], "TDN4")
        self.assertEqual([task["talk"] for task in data["tasks"]], [45, 90, 120, 90, 150, 120, 90])
        self.assertEqual(data["tasks"][0]["title"], "Rat geben")

    def test_dele_tarea_sayisi(self):
        b1 = self.post("/api/exam/speaking", {"level": "B1"}, lang="es")
        self.assertEqual((len(b1["tasks"]), b1["prep"]), (4, 15))
        b2 = self.post("/api/exam/speaking", {"level": "B2"}, lang="es")
        self.assertEqual((len(b2["tasks"]), b2["prep"]), (3, 20))
        self.assertTrue(all("talkMin" in task and "talkMax" in task for task in b2["tasks"]))


class GateAndErrorTests(ApiTest):
    def test_dil_kapilari(self):
        self.assertEqual(self.post("/api/exam/reading", {}, 404)["code"], "no_feature")          # İngilizcede IELTS var
        self.assertEqual(self.get("/api/exam/sets", 404, kind="reading", lang="en")["code"], "no_feature")
        self.assertEqual(self.post("/api/ielts/reading", {}, 404, lang="de")["code"], "no_feature")
        self.assertEqual(NET.gemini_prompts, [])

    def test_gemini_hatalari(self):
        before = len(self.get("/api/exam/sets", kind="reading", lang="de")["sets"])
        NET.gemini_mode = "quota"
        self.assertEqual(self.post("/api/exam/reading", {}, 503, lang="de")["code"], "quota")
        NET.gemini_mode = "bad_json"
        self.assertEqual(self.post("/api/exam/reading", {}, 502, lang="de")["code"], "bad_json")
        self.assertEqual(self.post("/api/exam/speaking", {}, 502, lang="es")["code"], "bad_json")
        self.assertEqual(len(self.get("/api/exam/sets", kind="reading", lang="de")["sets"]), before)  # hatalı istek set yazmaz


if __name__ == "__main__":
    unittest.main()
