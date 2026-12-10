"""
Kelime Defteri Flask uygulaması.

- web/ klasöründeki HTML/CSS/JS dosyalarını http://localhost:8000 adresinden sunar.
- /api/transcript?url=<youtube linki> : videonun İngilizce transkriptini
  cümlelere böler ve her kelimenin IPA (fonetik) telaffuzunu ekler.
- /api/song?url=<spotify şarkı linki> : şarkının zaman damgalı sözleri (LRCLIB); sözler video transkriptiyle
  aynı biçimde saklanır (kimlik sp:<id>), kelime listesi ve gramer aynı uçlardan alınır.
- /api/vocab?url=<youtube linki> : videodaki kelimeler, seviyelere göre.
- /api/translate?text=<cümle> : tek bir cümlenin Türkçe çevirisi.
- /api/grammar?url=<youtube linki> : videodaki gramer konuları (Gemini API, grammar.py).
- /api/syllables?word=<kelime> : kelimenin heceleri (IPA), "sondan başa" telaffuz alıştırması için.
- /api/occurrences?word=<kelime> : kelimenin daha önce açılmış videolarda geçtiği cümleler.
- /api/lesson?topic=<konu> ve /api/lesson/quiz : Gramer bölümü (lessons.py): konu anlatımı ve alıştırma.
- /api/wordbank : Pekiştir sayfası için seviyeli kelime haznesi (wordbank.py).
- /api/ielts/* : IELTS bölümü (ielts.py): Reading/Listening setleri, Writing konusu ve değerlendirmesi, Speaking soruları.
- /api/exam/* : İngilizce dışındaki dillerin sınav bölümü (exams.py): Almancada TestDaF, İspanyolcada DELE.
- /api/languages : öğrenilebilen diller (languages.py). Bütün /api/* istekleri ?lang= alır (yoksa İngilizce).
  Transkript, kelime listesi, çeviri, heceleme ve kelime araması dile göre çalışır; gramer, Pekiştir ve IELTS
  yalnızca dil kaydında o özellik varsa açılır (FEATURE_PATHS).
"""

from datetime import timedelta

import hmac
import mimetypes
import re
from pathlib import Path
from urllib.error import HTTPError

from flask import Flask, Response, abort, g, jsonify, request, send_from_directory, session

from . import accounts, storage, sync
from . import exams, grammar as grammar_module, ielts, languages, lessons, ratelimit, songs, synonyms, tenses, wordbank
from .config import APP_PASSWORD, APP_PUBLIC, ON_VERCEL, TWA_PACKAGE_NAME, TWA_SHA256_FINGERPRINTS, WEB_DIR
from .gemini import GeminiError
from .grammar import GrammarError, analyze_grammar
from .ipa import prepare_ipa, token_to_ipa
from .transcripts import (
    PACKS,
    SONG_ID,
    TranscriptError,
    cache_for,
    clean,
    extract_video_id,
    find_occurrences,
    get_transcript,
    load_transcripts,
    pack,
    transcript_cache,
)
from .vocab import build_vocab, translate_all, translate_sentence, translations_for

STATIC_TYPES = {".html", ".css", ".js", ".json", ".png", ".jpg", ".svg", ".ico", ".webp",  # .json: yalnızca web/data/ (önbellekler web/ dışında)
                ".webmanifest"}  # web/manifest.webmanifest: uygulama olarak kurulma (PWA, Android TWA)
mimetypes.add_type("application/manifest+json", ".webmanifest")  # Windows'un tür listesinde yok

# Şifre sorulmadan açılan adresler. İçlerinde kullanıcı verisi ya da API yok:
# - assetlinks.json: Google, Android uygulamasıyla sitenin aynı sahibe ait olduğunu şifre bilmeden doğrular.
# - Uygulama bildirimi ve simgeleri: Bubblewrap (APK üretici) ve tarayıcının kurulum ekranı bunları şifresiz ister.
PUBLIC_PATHS = {"/.well-known/assetlinks.json", "/manifest.webmanifest",
                "/icons/icon-192.png", "/icons/icon-512.png", "/icons/icon-maskable-512.png"}

app = Flask(__name__, static_folder=None)
if accounts.enabled():
    app.secret_key = accounts.SESSION_SECRET
app.config.update(SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax",
                  SESSION_COOKIE_SECURE=ON_VERCEL, PERMANENT_SESSION_LIFETIME=timedelta(days=180))
app.json.ensure_ascii = False  # IPA sembolleri JSON'da okunur kalsın

vocab_cache = {}  # (dil, video id) -> kelime listesi
load_transcripts()  # daha önce açılmış videoların transkriptleri (kelime araması için)


# ===== Giriş şifresi =====
# İnternete açılınca (Vercel) adresi bulan herkes Gemini kotasını ve çeviri sınırını harcayabilir.
# APP_PASSWORD verilirse her istek şifre ister (HTTP Basic: kullanıcı adı önemsiz). Tarayıcı şifreyi bir kez sorar,
# sonra sayfaların fetch istekleri de onu kendiliğinden gönderir.

def password_ok():
    auth = request.authorization
    given = (auth.password or "") if auth and auth.type == "basic" else ""
    return hmac.compare_digest(given.encode("utf-8"), APP_PASSWORD.encode("utf-8"))


@app.before_request
def require_password():
    if request.path in PUBLIC_PATHS:
        return None
    if APP_PASSWORD:
        if not password_ok():
            return Response("Kelime Defteri: şifre gerekli.", 401, {
                "WWW-Authenticate": 'Basic realm="Kelime Defteri", charset="UTF-8"',
                "Content-Type": "text/plain; charset=utf-8",
            })
    elif ON_VERCEL and not APP_PUBLIC:
        # Şifresiz yayın kazara olmasın: Vercel'de ya APP_PASSWORD ya da bilerek APP_PUBLIC=1 verilmeli.
        return Response("Kelime Defteri: Vercel ayarlarında APP_PASSWORD ortam değişkenini tanımla "
                        "(ya da herkese açık olsun istiyorsan APP_PUBLIC=1).", 503, {"Content-Type": "text/plain; charset=utf-8"})
    return None


# ===== Statik dosyalar =====

@app.get("/")
def home():
    return send_from_directory(WEB_DIR, "index.html")


FINGERPRINT = re.compile(r"^([0-9A-F]{2}:){31}[0-9A-F]{2}$")  # SHA-256, keytool biçimi (AB:CD:...)


@app.get("/.well-known/assetlinks.json")
def asset_links():
    """Digital Asset Links: Android uygulaması (TWA) siteyi adres çubuğu olmadan açabilsin diye.
    Gizli klasörler (.well-known dahil) web/ altından sunulmaz; yalnızca bu tek adres, ortam değişkenlerinden üretilir.
    Parmak izi yoksa ya da hiçbiri geçerli değilse 404 (yanlış bir dosya yayımlamaktansa hiç yayımlama)."""
    prints = [item.strip().upper() for item in TWA_SHA256_FINGERPRINTS.split(",")]
    prints = [item for item in prints if FINGERPRINT.match(item)]
    if not prints:
        abort(404)
    return jsonify([{
        "relation": ["delegate_permission/common.handle_all_urls"],
        "target": {"namespace": "android_app", "package_name": TWA_PACKAGE_NAME, "sha256_cert_fingerprints": prints},
    }])


@app.get("/<path:filename>")
def static_file(filename):
    # Sadece site dosyalarını sun (server.py gibi dosyalar dışarı açılmasın)
    if Path(filename).suffix.lower() not in STATIC_TYPES:
        abort(404)
    if any(part.startswith(".") for part in Path(filename).parts):
        abort(404)  # gizli dosya ve klasörler (.well-known/assetlinks.json yukarıda ayrı üretilir)
    return send_from_directory(WEB_DIR, filename)


# ===== API =====

def error(message, status):
    return jsonify({"error": message}), status


# Bu yollar dil kaydında ilgili özellik yoksa kapalıdır (ör. İspanyolcada IELTS yok)
FEATURE_PATHS = (("/api/grammar", "grammar"), ("/api/lesson", "grammar"), ("/api/wordbank", "wordbank"), ("/api/ielts", "ielts"),
                 ("/api/tenses", "tenses"), ("/api/exam", "exam"))


@app.before_request
def choose_language():
    """Her API isteği çalışılan dili ?lang= ile taşır (web/js/lang.js apiUrl ekler). Verilmezse İngilizce.
    Seçilen dil g.lang içinde durur; dile özgü kodlar oradan okur."""
    if not request.path.startswith("/api/"):
        return None
    if request.path in ("/api/account", "/api/sync") or request.path.startswith("/api/auth/"):
        return None
    code = languages.resolve(request.args.get("lang"))
    if code is None:
        return error("Bu dil henüz desteklenmiyor.", 400)
    g.lang = code
    for prefix, feature in FEATURE_PATHS:
        if request.path.startswith(prefix) and feature not in languages.info(code)["features"]:
            return jsonify({"error": f"Bu bölüm {languages.info(code)['name']} için henüz hazır değil.", "code": "no_feature"}), 404
    return None


def client_ip():
    """Ziyaretçinin IP adresi. Vercel x-vercel-forwarded-for başlığını kendisi yazar (dışarıdan gelen değeri ezer);
    yerelde başlıklara güvenilmez, bağlantının adresi kullanılır."""
    if ON_VERCEL:
        forwarded = request.headers.get("x-vercel-forwarded-for") or request.headers.get("x-forwarded-for") or ""
        if forwarded.strip():
            return forwarded.split(",")[0].strip()
    return request.remote_addr or ""


@app.before_request
def limit_requests():
    """Maliyetli API uçlarında ziyaretçi başına istek sınırı (backend/ratelimit.py; varsayılan yalnızca Vercel'de)."""
    if not request.path.startswith("/api/"):
        return None
    if ratelimit.cookie_ok(request.cookies.get(ratelimit.PASS_COOKIE)):
        g.rate_exempt = True  # site sahibinin tarayıcısı: sınır yok, günlük Gemini bütçesinden de düşmez
        return None
    body = request.get_json(silent=True) if request.method == "POST" and request.path == "/api/tenses" else None
    group = ratelimit.group_of(request.method, request.path, request.args, body)
    wait = ratelimit.check(group, client_ip()) if group else None
    if wait is None:
        return None
    minutes = max(1, -(-wait // 60))
    response = jsonify({"error": f"Çok sık istek gönderildi. {minutes} dakika sonra yeniden dene.", "code": "rate_limited"})
    response.status_code = 429
    response.headers["Retry-After"] = str(wait)
    return response


# Muafiyet anahtarı: site sahibi anahtar.html sayfasında RATE_LIMIT_PASS değerini bir kez girer, tarayıcısı çerez alır.

@app.get("/api/pass")
def pass_status():
    return jsonify({"configured": ratelimit.pass_configured(), "exempt": bool(g.get("rate_exempt"))})


@app.post("/api/pass")
def pass_enter():
    if not ratelimit.pass_configured():
        return jsonify({"error": "Sunucuda muafiyet anahtarı tanımlı değil (RATE_LIMIT_PASS).", "code": "not_configured"}), 404
    data = request.get_json(silent=True) or {}
    if not ratelimit.pass_ok(data.get("key")):
        return jsonify({"error": "Anahtar yanlış.", "code": "wrong_key"}), 403
    response = jsonify({"exempt": True})
    response.set_cookie(ratelimit.PASS_COOKIE, ratelimit.pass_token(ratelimit.PASS_KEY), max_age=ratelimit.PASS_COOKIE_AGE,
                        httponly=True, secure=ON_VERCEL, samesite="Lax", path="/")
    return response


@app.delete("/api/pass")
def pass_leave():
    response = jsonify({"exempt": False})
    response.delete_cookie(ratelimit.PASS_COOKIE, path="/", httponly=True, secure=ON_VERCEL, samesite="Lax")
    return response


@app.get("/api/languages")
def language_list():
    return jsonify({"default": languages.DEFAULT, "languages": languages.public_list()})


NOT_A_LINK = "Bu geçerli bir YouTube ya da Spotify şarkı linki değil."


def youtube_id(url):
    """Dinleme alıştırmaları için YouTube video id'si; ayrıştırılamayan metinde ("https://[") None (400)."""
    try:
        return extract_video_id(str(url))
    except ValueError:
        return None


def source_id(url):
    """Linkten kaynak kimliği: YouTube video id'si ya da Spotify şarkısı için sp:<id>; tanınmazsa None."""
    try:
        video_id = extract_video_id(url)
    except ValueError:  # "https://[" gibi ayrıştırılamayan metin: link değil sayılır (400)
        video_id = None
    if video_id:
        return video_id
    track_id = songs.extract_track_id(url)
    return songs.song_id(track_id) if track_id else None


@app.get("/api/transcript")
def transcript():
    video_id = source_id(request.args.get("url", ""))
    if not video_id:
        return error(NOT_A_LINK, 400)
    try:
        return jsonify(get_transcript(video_id, g.lang))
    except TranscriptError as exc:
        return error(exc.message, exc.status)


@app.get("/api/vocab")
def vocabulary():
    """Videodaki kelimeler: seviyelere göre (A1...C2) + phrasal verb'ler, Türkçe anlamlarıyla."""
    video_id = source_id(request.args.get("url", ""))
    if not video_id:
        return error(NOT_A_LINK, 400)
    key = (g.lang, video_id)
    if key in vocab_cache:
        return jsonify(vocab_cache[key])
    try:
        lines = get_transcript(video_id, g.lang)["lines"]
    except TranscriptError as exc:
        return error(exc.message, exc.status)

    if g.lang in PACKS:
        lang = g.lang
        data = PACKS[lang].build_vocab(lines, lambda texts: translate_all(texts, lang), translations_for(lang))
    else:
        data = build_vocab(lines, token_to_ipa, prepare_ipa)
    if data["translationError"] is None:  # eksik çeviriyle önbelleğe alma, sonra tekrar denensin
        vocab_cache[key] = data
    return jsonify(data)


@app.get("/api/grammar")
def grammar():
    """Videodaki gramer konuları (Gemini API): {"model", "topics": [...], "truncated"}.
    Hata: {"error": mesaj, "code": "no_key" | "bad_key" | "quota" | ...}."""
    video_id = source_id(request.args.get("url", ""))
    if not video_id:
        return error(NOT_A_LINK, 400)
    try:
        lines = get_transcript(video_id, g.lang)["lines"]
    except TranscriptError as exc:
        return error(exc.message, exc.status)
    try:
        return jsonify(analyze_grammar(video_id, lines, g.lang))
    except GrammarError as exc:
        return jsonify({"error": exc.message, "code": exc.code}), exc.status


# ===== Şarkılar (Spotify linki → LRCLIB sözleri) =====

def lyrics_choice(raw):
    """?lyrics= değeri: LRCLIB kayıt numarası (pozitif tam sayı); yoksa None, bozuksa ValueError."""
    raw = (raw or "").strip()
    if not raw:
        return None
    if not (raw.isascii() and raw.isdigit()):
        raise ValueError(raw)
    return int(raw)


def spotify_duration(raw):
    """?duration= saniye; sayı değilse ya da anlamsızsa yok sayılır."""
    try:
        value = float(raw)
    except (TypeError, ValueError):
        return None
    return value if 0 < value < 36000 else None  # nan ve inf bu aralığın dışında kalır


@app.get("/api/song")
def song():
    """Spotify şarkısının sözleri: ?url=&lyrics=<LRCLIB no>&duration=<sn>&choose=1 (aday listesini zorla).
    Tek uygun söz varsa şarkı (transkript biçimi + kind/title/artist/thumbnail/lrclibId/languageWarning),
    birden çok sanatçı ya da süre uyuşmazlığı varsa {"choose": true, "title", "thumbnail", "candidates"} döner."""
    link = request.args.get("url", "")
    track_id = songs.extract_track_id(link)
    if not track_id:
        if songs.is_spotify_link(link):
            return error("Yalnızca tek bir şarkının linkini yapıştır.", 400)
        return error("Bu geçerli bir Spotify şarkı linki değil.", 400)
    try:
        chosen = lyrics_choice(request.args.get("lyrics"))
    except ValueError:
        return error("Geçersiz söz seçimi.", 400)

    # choose=1: "Başka söz seç" düğmesi; önbellek atlanır, tek aday olsa bile aday listesi döner
    force_choice = request.args.get("choose") == "1" and chosen is None

    sid = songs.song_id(track_id)
    if chosen is None and not force_choice:  # daha önce açılmış şarkı: ağa çıkmadan önbellekten
        try:
            return jsonify(get_transcript(sid, g.lang))
        except TranscriptError:
            pass

    try:
        try:
            meta = songs.song_meta(track_id)
        except songs.SongError:
            raise songs.SongError("Spotify'dan şarkı bilgisi alınamadı.", 502)  # bulunamadı da ağ hatası da aynı
        if chosen is not None:
            # Seçilen söz bu şarkının adaylarından biri olmalı: rastgele bir LRCLIB kaydı herkesin gördüğü
            # ortak önbellekteki sözlerin üstüne yazılamasın ("Başka söz seç" listesi de bu adaylardan gelir)
            candidate = next((c for c in songs.find_lyrics(meta["title"]) if c["id"] == chosen), None)
            if candidate is None:
                raise songs.SongError("Bu sürüm için zaman damgalı söz bulunamadı.", 404)
        else:
            candidates = songs.find_lyrics(meta["title"])
            if not candidates:
                raise songs.SongError("Bu şarkının zaman damgalı sözleri bulunamadı.", 404)
            candidate = None if force_choice else songs.choose_candidate(candidates, spotify_duration(request.args.get("duration")))
            if candidate is None:
                return jsonify({"choose": True, "title": meta["title"], "thumbnail": meta["thumbnail"],
                                "candidates": songs.public_candidates(candidates)})
        data = songs.get_song(track_id, candidate, meta, g.lang)
    except songs.SongError as exc:
        return error(exc.message, exc.status)
    # Sözler değişmiş olabilir ("Başka söz seç"): eski söze göre hazırlanmış kelime listesi ve gramer analizi kalmasın
    vocab_cache.pop((g.lang, sid), None)
    grammar_module.forget(sid, g.lang)
    return jsonify(data)


@app.get("/api/syllables")
def syllable_list():
    """Kelimenin heceleri: {"word", "syllables": [{"ipa", "stress": 0|1|2}]}. stress: 1 ana vurgu, 2 ikincil."""
    word = clean(request.args.get("word", "")).lower().replace("’", "'")[:40]
    speech = pack(g.lang)
    if not speech.WORD.fullmatch(word):
        return error(f"Tek bir {languages.info(g.lang)['name']} kelime yaz.", 400)
    parts = speech.syllabify(word)
    if not parts:
        return error("Bu kelimenin okunuşu sözlükte yok.", 404)
    return jsonify({"word": word, "syllables": parts})


@app.get("/api/occurrences")
def occurrences():
    """Kelimenin daha önce açılmış videolarda geçtiği cümleler:
    {"word", "forms", "total", "searched", "videos": [{"videoId", "title", "count", "hits": [{"line", "start", "text", "span"}]}]}."""
    result = find_occurrences(clean(request.args.get("word", ""))[:80], g.lang)
    if result is None:
        return error("Aranacak kelime yok.", 400)
    return jsonify(result)


@app.get("/api/translate")
def translate():
    """Tek bir cümlenin Türkçe çevirisi: {"tr": "..."}. Video sayfasındaki "Çevir" düğmeleri kullanır."""
    text = clean(request.args.get("text", ""))[:600]
    if not text:
        return error("Çevrilecek metin yok.", 400)
    try:
        return jsonify({"tr": translate_sentence(text, g.lang)})
    except HTTPError as exc:
        if exc.code == 429:  # Google kısa sürede çok istek geldiğini söylüyor
            return error("Çeviri servisi şu an istekleri sınırlıyor. Birkaç dakika sonra yeniden dene.", 503)
        return error(f"Çeviri servisi hata verdi (kod {exc.code}).", 502)
    except Exception as exc:  # ağ hatası, engelleme, beklenmeyen yanıt
        return error(f"Çeviri servisine ulaşılamadı ({exc.__class__.__name__}).", 502)


# ===== IELTS bölümü =====

def ielts_call(action):
    """IELTS uçlarının ortak hata biçimi: {"error": mesaj, "code": tür}."""
    try:
        return jsonify(action())
    except GeminiError as exc:
        return jsonify({"error": exc.message, "code": exc.code}), exc.status
    except TranscriptError as exc:
        return jsonify({"error": exc.message, "code": "transcript"}), exc.status


def body_value(name, default=""):
    data = request.get_json(silent=True)
    return data.get(name, default) if isinstance(data, dict) else default


def body_task():
    task = body_value("task", 0)
    return task if isinstance(task, int) and not isinstance(task, bool) else 0


def body_level():
    """Zorluk seviyesi (bant 5-8); verilmezse ielts.py varsayılanı kullanır."""
    level = body_value("level", 0)
    return level if isinstance(level, int) and not isinstance(level, bool) else 0


@app.post("/api/ielts/reading")
def ielts_reading():
    """Yeni Reading seti üretir: {"module": "academic" | "general", "level": 5-8}."""
    return ielts_call(lambda: ielts.make_reading(str(body_value("module")), body_level()))


@app.post("/api/ielts/listening")
def ielts_listening():
    """Bir videonun transkriptinden dinleme soruları: {"url": youtube linki ya da video id}."""
    def action():
        video_id = youtube_id(body_value("url"))
        if not video_id:
            raise GeminiError("Bu geçerli bir YouTube linki değil.", 400, "bad_request")
        data = get_transcript(video_id)
        return ielts.make_listening(video_id, data.get("title", ""), data["lines"], body_level())
    return ielts_call(action)


@app.post("/api/ielts/writing-task")
def ielts_writing_task():
    """Writing konusu: {"module", "task": 1 | 2}."""
    return ielts_call(lambda: ielts.make_writing_task(str(body_value("module")), body_task(), body_level()))


@app.post("/api/ielts/writing-review")
def ielts_writing_review():
    """Writing cevabının tahmini değerlendirmesi: {"module", "task", "prompt", "essay"}."""
    return ielts_call(lambda: ielts.review_writing(
        str(body_value("module")), body_task(), body_value("prompt"), body_value("essay"), body_value("target", None)))


@app.post("/api/ielts/speaking")
def ielts_speaking():
    """Speaking Part 1-2-3 soruları."""
    return ielts_call(lambda: ielts.make_speaking(body_level()))


@app.post("/api/ielts/grammar")
def ielts_grammar():
    """Gramer tekrarı alıştırması: {"topic": konu anahtarı, "level": 5-8}."""
    return ielts_call(lambda: ielts.make_grammar(str(body_value("topic")), body_level()))


@app.get("/api/ielts/sets")
def ielts_sets():
    """Kayıtlı setlerin listesi: ?kind=reading | listening."""
    return jsonify({"sets": ielts.list_sets(request.args.get("kind", ""))})


@app.get("/api/ielts/set")
def ielts_set():
    """Kayıtlı tek set: ?kind=&id=."""
    data = ielts.load_set(request.args.get("kind", ""), request.args.get("id", ""))
    if data is None:
        return error("Set bulunamadı.", 404)
    return jsonify(data)


@app.get("/api/ielts/videos")
def ielts_videos():
    """Daha önce açılmış (transkripti kayıtlı) videolar: Listening için seçim listesi."""
    videos = [{"videoId": data["videoId"], "title": data.get("title", ""), "lines": len(data["lines"])}
              for data in transcript_cache.values() if not SONG_ID.match(data["videoId"])]  # şarkılar Listening'e girmez
    return jsonify({"videos": sorted(videos, key=lambda video: video["title"].lower())})


# ===== Sınav bölümü: TestDaF (de), DELE (es) =====

def body_exam_level():
    """Sınav seviyesi: TestDaF "TDN3" | "TDN4" | "TDN5", DELE "B1" | "B2" | "C1"; geçersizse exams.py varsayılanı."""
    level = body_value("level", "")
    return level if isinstance(level, str) else ""


@app.post("/api/exam/reading")
def exam_reading():
    """Yeni okuma seti: {"level"}."""
    return ielts_call(lambda: exams.make_reading(g.lang, body_exam_level()))


@app.post("/api/exam/listening")
def exam_listening():
    """O dilde açılmış bir videonun transkriptinden dinleme soruları: {"url": youtube linki ya da video id, "level"}."""
    def action():
        video_id = youtube_id(body_value("url"))
        if not video_id:
            raise GeminiError("Bu geçerli bir YouTube linki değil.", 400, "bad_request")
        data = get_transcript(video_id, g.lang)
        return exams.make_listening(g.lang, video_id, data.get("title", ""), data["lines"], body_exam_level())
    return ielts_call(action)


@app.post("/api/exam/writing-task")
def exam_writing_task():
    """Yazma görevi: {"level", "task": 1 | 2}."""
    return ielts_call(lambda: exams.make_writing_task(g.lang, body_exam_level(), body_task()))


@app.post("/api/exam/writing-review")
def exam_writing_review():
    """Yazılan metnin tahmini değerlendirmesi: {"level", "task", "prompt", "essay"}."""
    return ielts_call(lambda: exams.review_writing(
        g.lang, body_exam_level(), body_task(), body_value("prompt"), body_value("essay")))


@app.post("/api/exam/speaking")
def exam_speaking():
    """Konuşma görevleri: {"level"}."""
    return ielts_call(lambda: exams.make_speaking(g.lang, body_exam_level()))


@app.get("/api/exam/sets")
def exam_sets():
    """Kayıtlı setler: ?kind=reading | listening (seçili dilin sınavı)."""
    return jsonify({"sets": exams.list_sets(g.lang, request.args.get("kind", ""))})


@app.get("/api/exam/set")
def exam_set():
    """Kayıtlı tek set: ?kind=&id=."""
    data = exams.load_set(g.lang, request.args.get("kind", ""), request.args.get("id", ""))
    if data is None:
        return error("Set bulunamadı.", 404)
    return jsonify(data)


@app.get("/api/exam/videos")
def exam_videos():
    """Seçili dilde daha önce açılmış videolar: dinleme alıştırması için (şarkılar hariç)."""
    videos = [{"videoId": data["videoId"], "title": data.get("title", ""), "lines": len(data["lines"])}
              for data in list(cache_for(g.lang).values()) if not SONG_ID.match(data["videoId"])]
    return jsonify({"videos": sorted(videos, key=lambda video: video["title"].lower())})


# ===== Gramer bölümü (genel İngilizce) =====

@app.get("/api/lesson")
def lesson():
    """Konunun ayrıntılı anlatımı: ?topic=<anahtar>[&fresh=1]. İlk açılışta Gemini üretir, sonra önbellekten gelir."""
    return ielts_call(lambda: lessons.get_lesson(request.args.get("topic", ""), request.args.get("fresh") == "1", g.lang))


@app.post("/api/lesson/quiz")
def lesson_quiz():
    """Konunun alıştırması: {"topic": anahtar}."""
    return ielts_call(lambda: lessons.make_quiz(str(body_value("topic")), g.lang))


# ===== Zaman çizgisi: cümle dönüştürücü (yalnızca İngilizce) =====

@app.post("/api/tenses")
def tense_convert():
    """Cümlenin 12 zamandaki hâlleri: {"sentence": metin, "ai": false}. Önce kurallar (anında);
    kural çözemezse {"supported": false, "reason"} döner. "ai": true → Gemini (önbellekli)."""
    sentence = str(body_value("sentence"))[:400]
    if not sentence.strip():
        return error("Dönüştürülecek bir cümle yaz.", 400)
    if body_value("ai", False) is True:
        return ielts_call(lambda: tenses.convert_ai(sentence))
    return jsonify(tenses.convert(sentence))


# ===== Eş anlamlılar (Kartlar, Kelimeler, Sözlük) =====

@app.get("/api/synonyms")
def synonym_list():
    """Kelimenin anlamlarına göre gruplanmış eş anlamlıları: ?word=<kelime>. İlk istekte Gemini üretir, sonra önbellekten."""
    return ielts_call(lambda: synonyms.get_synonyms(request.args.get("word", ""), g.lang))


# ===== Pekiştir sayfası: seviyeli kelime haznesi =====

@app.get("/api/wordbank/sources")
def word_bank_sources():
    """İçe aktarılmış kelime listesi var mı: {"name": ad, "levels": {"B2": adet, ...}}."""
    return jsonify(wordbank.list_sources(g.lang))


@app.post("/api/wordbank")
def word_bank():
    """Seviyeden rastgele kelimeler: {"level": "B1", "count": 12, "exclude": ["bilinen", "kelimeler"]}."""
    def action():
        count = body_value("count", 12)
        exclude = body_value("exclude", [])
        return wordbank.get_words(
            str(body_value("level")),
            count if isinstance(count, int) and not isinstance(count, bool) else 12,
            [word for word in exclude if isinstance(word, str)][:3000] if isinstance(exclude, list) else [],
            str(body_value("topic", "") or ""),  # kelime konusu (web/data/kelime-konulari.json); boş = karışık
            g.lang,
        )
    return ielts_call(action)

# ===== Üyelik ve eşitleme =====

def account_error(message, code, status):
    return jsonify({"error": message, "code": code}), status


@app.before_request
def account_json_required():
    if ((request.method == "POST" and (request.path.startswith("/api/auth/") or request.path == "/api/sync"))
            or (request.method == "DELETE" and request.path == "/api/account")) and not request.is_json:
        return account_error("JSON içerik gerekli.", "json_required", 415)
    return None


@app.get("/api/account")
def account_info():
    active = accounts.enabled()
    user = accounts.current_user() if active else None
    return jsonify({"enabled": active, "clientId": accounts.GOOGLE_CLIENT_ID if active else None,
                    "user": accounts.public_user(user) if user else None, "testLogin": accounts.test_login_allowed()})


@app.post("/api/auth/google")
def auth_google():
    if not accounts.enabled():
        return account_error("Üyelik yapılandırılmamış.", "not_configured", 404)
    data = request.get_json(silent=True)
    try:
        info = accounts.verify_google_token(data.get("credential") if isinstance(data, dict) else None)
        profile = accounts.save_profile(info)
    except (ValueError, TypeError, AttributeError):
        return account_error("Google girişi doğrulanamadı.", "bad_token", 401)
    except OSError:
        return account_error("Kullanıcı kaydedilemedi.", "storage_error", 503)
    accounts.login(profile)
    return jsonify({"user": accounts.public_user(profile)})


@app.post("/api/auth/test")
def auth_test():
    if not accounts.test_login_allowed() or not accounts.enabled():
        return account_error("Test girişi kullanılamıyor.", "not_configured", 404)
    data = request.get_json(silent=True)
    data = data if isinstance(data, dict) else {}
    sub = data.get("sub")
    try:
        profile = accounts.save_profile({"sub": sub, "name": data.get("name", ""), "email": f"{sub}@test.local"})
    except ValueError:
        return account_error("Geçersiz kullanıcı kimliği.", "bad_user", 400)
    except OSError:
        return account_error("Kullanıcı kaydedilemedi.", "storage_error", 503)
    accounts.login(profile)
    return jsonify({"user": accounts.public_user(profile)})


@app.post("/api/auth/logout")
def auth_logout():
    if app.secret_key:
        session.clear()
    return jsonify({"ok": True})


@app.delete("/api/account")
def account_delete():
    user = accounts.current_user() if accounts.enabled() else None
    if not user:
        return account_error("Giriş yapman gerekiyor.", "login_required", 401)
    sub = user["sub"]
    manifest_name = f"users/{sub}/manifest.json"
    manifest = storage.read(manifest_name, {})
    documents = storage.read_folder(f"users/{sub}/k", limit=100000)
    keys = set(manifest.get("keys", {}))
    keys.update(doc.get("name") for doc in documents if isinstance(doc, dict))
    names = [sync.document(sub, name) for name in keys if sync.allowed(name)]
    names += [manifest_name, f"users/{sub}/profile.json"]
    if not all(storage.delete(name) for name in names):
        return account_error("Hesap verileri silinemedi.", "storage_error", 503)
    session.clear()
    return jsonify({"ok": True})


@app.post("/api/sync")
def account_sync():
    user = accounts.current_user() if accounts.enabled() else None
    if not user:
        return account_error("Giriş yapman gerekiyor.", "login_required", 401)
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or not isinstance(data.get("changes"), dict):
        return account_error("Değişiklikler sözlük olmalı.", "bad_changes", 400)
    rev = data.get("rev", 0)
    rev = rev if isinstance(rev, int) and not isinstance(rev, bool) and rev >= 0 else 0
    try:
        return jsonify(sync.apply(user["sub"], rev, data["changes"]))
    except sync.SyncError as exc:
        return account_error(str(exc), "sync_error", exc.status)
    except (TypeError, ValueError):
        return account_error("Geçersiz eşitleme verisi.", "bad_changes", 400)
