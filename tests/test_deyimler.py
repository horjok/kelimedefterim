"""Deyimler sayfası: data/deyimler*.json yapısı (deyimler.js okur) ve dil kaydı."""

from tests.support import ApiTest  # support her zaman önce (ortamı hazırlar)

import re
import unittest

FILES = {"en": "/data/deyimler.json", "es": "/data/deyimler-es.json", "de": "/data/deyimler-de.json"}
# Videolarda aranan biçimde yer tutucu olmamalı: çekimi ya da zamiri değişir, aranamaz
PLACEHOLDERS = {
    "en": r"\b(someone|something)\b|\bone's\b",
    "es": r"\b(alguien|algo)\b",
    "de": r"\b(jemand|jemanden|jemandem|etwas|sich)\b",
}


def mark(sentence, query):
    """deyimler.js idiomMark ile aynı kural: ilk kelimenin kökü + çekim eki, sonra kalan kelimeler."""
    words = [word for word in re.split(r"[\s-]+", query) if word]
    first = words[0]
    stem = first[:-2] if len(first) > 4 else re.sub(r"(e|y)$", "", first)
    rest = r"[\s-]+".join(re.escape(word) for word in words[1:])
    pattern = r"(?<![^\W\d_])" + re.escape(stem) + r"[^\W\d_]*" + (r"[\s-]+" + rest if rest else "")
    return re.search(pattern, sentence, re.IGNORECASE)


class IdiomTests(ApiTest):
    def test_veri_yapisi(self):
        for lang, path in FILES.items():
            data = self.static_json(path)
            topics = {topic["key"] for topic in data["topics"]}
            keys = [idiom["key"] for idiom in data["idioms"]]
            self.assertGreaterEqual(len(keys), 60, lang)
            self.assertEqual(len(keys), len(set(keys)), lang)
            for idiom in data["idioms"]:
                name = f"{lang}:{idiom['key']}"
                self.assertRegex(idiom["key"], r"^[a-z0-9-]+$", name)  # adresteki #<key>
                self.assertIn(idiom["topic"], topics, name)
                self.assertIn(idiom["level"], {"B1", "B2", "C1"}, name)
                for field in ("phrase", "tr", "note", "ex", "exTr"):
                    self.assertTrue(idiom[field].strip(), (name, field))
                query = idiom.get("q") or (re.sub(r"^(the|a|an) ", "", idiom["phrase"]) if lang == "en" else idiom["phrase"])
                self.assertNotRegex(query, PLACEHOLDERS[lang], name)
                self.assertIsNotNone(mark(idiom["ex"], query), f"{name}: örnekte deyim bulunamadı")
            for topic in topics:
                self.assertIn(topic, {idiom["topic"] for idiom in data["idioms"]}, lang)

    def test_uc_dilde_acik(self):
        codes = {item["code"]: item for item in self.get("/api/languages")["languages"]}
        for lang in FILES:
            self.assertIn("idioms", codes[lang]["features"], lang)


if __name__ == "__main__":
    unittest.main()
