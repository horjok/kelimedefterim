"""
İstek sınırı: herkese açık sitede (Vercel, APP_PUBLIC=1) tek bir ziyaretçi Gemini kotasını, Google çeviri sınırını
ve önbellek deposunu tüketemesin.

İki katman:
- Ziyaretçi başına (IP) pencere sayacı: maliyetli uçlar üç gruba ayrılır (aşağıda GROUP_LIMITS). Sınır aşılınca
  app.py 429 döner ("rate_limited"), Retry-After başlığıyla.
- Bütün site için günlük Gemini bütçesi: gerçekten yapılan her Gemini çağrısı (yedek model denemeleri dahil) sayılır;
  bütçe dolunca gemini.call_gemini GeminiError("daily_limit", 503) fırlatır.

Sayaçlar Upstash Redis ayarlıysa orada (bütün Vercel kopyaları aynı sayacı görür), yoksa süreç belleğinde tutulur.
Varsayılan olarak yalnızca Vercel'de açıktır: yerelde tek kullanıcı vardır. RATE_LIMIT=1 yerelde de açar, RATE_LIMIT=0
Vercel'de kapatır. Günlük Gemini bütçesi GEMINI_DAILY_LIMIT ile değişir (0 = sınırsız).
Sayaç deposuna ulaşılamazsa istek geçer (site bozulmasın), durum günlüğe düşer.
IP adresi depoya yazılmaz: anahtar adresin kısaltılmış SHA-256 özetidir.

Muafiyet anahtarı (site sahibi için): RATE_LIMIT_PASS ortam değişkeni (en az 16 karakter) verilirse anahtar.html
sayfasında bir kez girilir; sunucu o tarayıcıya httponly bir çerez (kd_pass) yazar. Çerezin değeri anahtarın kendisi
değil, anahtardan türetilen HMAC'tir; anahtar değişince eski çerezler geçersiz olur. Çerezli istekler ziyaretçi sınırına
ve günlük Gemini bütçesine takılmaz (bütçeden de düşmez). Yanlış anahtar denemeleri "pass" grubunda sınırlıdır.
"""

import hashlib
import hmac
import logging
import math
import os
import threading
import time

from flask import g, has_request_context

from . import storage
from .config import ON_VERCEL

log = logging.getLogger("kelime-defteri")

MINUTE = 60
DAY = 24 * 60 * 60


def env_flag(name, default):
    value = os.environ.get(name, "").strip()
    return default if value == "" else value not in ("0", "false", "no", "off")


def env_int(name, default):
    try:
        return max(0, int(os.environ.get(name, "").strip()))
    except ValueError:
        return default


ENABLED = env_flag("RATE_LIMIT", ON_VERCEL)
DAILY_GEMINI = env_int("GEMINI_DAILY_LIMIT", 500)

# Grup -> [(pencere saniyesi, en çok istek)]. Sayılar bir öğrencinin normal kullanımına bolca yeter.
GROUP_LIMITS = {
    # Her istek yeni bir Gemini üretimi: sınav/IELTS setleri, yazma değerlendirmesi, alıştırma, fresh=1, AI zaman dönüştürücü
    "ai": [(10 * MINUTE, 15), (DAY, 60)],
    # Gemini yalnızca önbellekte yoksa çağrılır: ders anlatımı, video gramer analizi, eş anlamlılar, Pekiştir haznesi
    "ai-cached": [(10 * MINUTE, 60), (DAY, 300)],
    # Google çeviri, YouTube, Spotify/LRCLIB: transkript, kelime listesi, cümle çevirisi, şarkı
    "net": [(10 * MINUTE, 150)],
    # Muafiyet anahtarı denemeleri: tahmin etmeye çalışana karşı
    "pass": [(10 * MINUTE, 10)],
    "auth": [(10 * MINUTE, 20)],
    "sync": [(10 * MINUTE, 300)],
}

PASS_MIN_LENGTH = 16
PASS_COOKIE = "kd_pass"
PASS_COOKIE_AGE = 365 * DAY


def load_pass_key():
    key = os.environ.get("RATE_LIMIT_PASS", "").strip()
    if key and len(key) < PASS_MIN_LENGTH:
        log.warning("RATE_LIMIT_PASS en az %d karakter olmalı; muafiyet anahtarı kapalı.", PASS_MIN_LENGTH)
        return ""
    return key


PASS_KEY = load_pass_key()


def pass_token(key):
    """Çereze yazılan değer: anahtarın kendisi değil, ondan türetilen HMAC."""
    return hmac.new(key.encode("utf-8"), b"kelime-defteri:istek-siniri-muafiyeti", hashlib.sha256).hexdigest()


def pass_configured():
    return bool(PASS_KEY)


def pass_ok(given):
    """Girilen anahtar doğru mu (sabit sürede karşılaştırılır)."""
    if not PASS_KEY or not isinstance(given, str):
        return False
    return hmac.compare_digest(given.strip().encode("utf-8"), PASS_KEY.encode("utf-8"))


def cookie_ok(value):
    """Tarayıcının gönderdiği muafiyet çerezi geçerli mi."""
    if not PASS_KEY or not value:
        return False
    return hmac.compare_digest(value.encode("utf-8"), pass_token(PASS_KEY).encode("utf-8"))


def request_exempt():
    """Şu anki istek muafiyet çereziyle mi geldi (app.limit_requests g.rate_exempt yazar)."""
    return has_request_context() and bool(g.get("rate_exempt"))

memory = {}          # anahtar -> (sayaç, bitiş zamanı); Redis yokken
memory_lock = threading.Lock()


def reset_memory():
    """Testler için: bellekteki sayaçları sil."""
    with memory_lock:
        memory.clear()


def group_of(method, path, args, body):
    """İsteğin sayıldığı grup; sınırsız (ucuz ya da yerel) uçlarda None."""
    if method == "POST" and path.startswith("/api/auth/"):
        return "auth"
    if path == "/api/sync":
        return "sync"
    if method == "POST" and (path.startswith("/api/ielts/") or path.startswith("/api/exam/")):
        return "ai"
    if method == "POST" and path == "/api/lesson/quiz":
        return "ai"
    if path == "/api/lesson" and args.get("fresh") == "1":
        return "ai"
    if method == "POST" and path == "/api/tenses":
        return "ai" if isinstance(body, dict) and body.get("ai") else None  # kural yolu yerel ve ucuz
    if path in ("/api/lesson", "/api/grammar", "/api/synonyms", "/api/wordbank"):
        return "ai-cached"
    if path in ("/api/translate", "/api/vocab", "/api/transcript", "/api/song"):
        return "net"
    if method == "POST" and path == "/api/pass":
        return "pass"
    return None


def client_key(ip):
    return hashlib.sha256((ip or "?").encode("utf-8")).hexdigest()[:16]


def count(keys, now):
    """Her (ad, pencere) için sayacı 1 artırır; [(sayaç, kalan saniye)] döndürür. Hata: OSError/ValueError."""
    buckets = []
    for name, window in keys:
        bucket = int(now // window)
        buckets.append((f"rl:{name}:{window}:{bucket}", window, (bucket + 1) * window - now))
    if storage.USE_REDIS:
        commands = []
        for key, window, _left in buckets:
            commands += [["INCR", storage.PREFIX + key], ["EXPIRE", storage.PREFIX + key, window + MINUTE]]
        replies = storage.redis(*commands)
        return [(int(replies[2 * index]), left) for index, (_key, _window, left) in enumerate(buckets)]
    result = []
    with memory_lock:
        if len(memory) > 10000:  # süresi dolanları ara sıra temizle
            for key in [key for key, (_value, until) in memory.items() if until <= now]:
                del memory[key]
        for key, _window, left in buckets:
            value, until = memory.get(key, (0, now + left))
            if until <= now:
                value, until = 0, now + left
            memory[key] = (value + 1, until)
            result.append((value + 1, left))
    return result


def check(group, ip, now=None):
    """Ziyaretçinin bu gruptaki isteği sınırın içindeyse None, değilse kaç saniye sonra yeniden deneyebileceği."""
    if not ENABLED or group not in GROUP_LIMITS:
        return None
    now = time.time() if now is None else now
    limits = GROUP_LIMITS[group]
    who = client_key(ip)
    try:
        counts = count([(f"{group}:{who}", window) for window, _limit in limits], now)
    except (OSError, ValueError) as exc:
        log.warning("İstek sınırı sayacı okunamadı, istek geçiyor: %s", exc)
        return None
    waits = [left for (value, left), (_window, limit) in zip(counts, limits) if value > limit]
    return max(1, math.ceil(max(waits))) if waits else None


def spend_gemini(now=None):
    """Günlük Gemini bütçesinden bir çağrı düşer. Bütçe dolmuşsa False (çağrı yapılmamalı).
    Muafiyet çereziyle gelen istek bütçeye takılmaz ve bütçeden düşmez."""
    if not ENABLED or not DAILY_GEMINI or request_exempt():
        return True
    now = time.time() if now is None else now
    try:
        [(value, _left)] = count([("gemini", DAY)], now)
    except (OSError, ValueError) as exc:
        log.warning("Günlük Gemini sayacı okunamadı, çağrı geçiyor: %s", exc)
        return True
    return value <= DAILY_GEMINI
