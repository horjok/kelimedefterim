import logging
import os
import re
import time

from flask import g, session

from . import storage
from .config import ON_VERCEL

log = logging.getLogger("kelime-defteri")
GOOGLE_CLIENT_ID = os.environ.get("GOOGLE_CLIENT_ID", "").strip()
SESSION_SECRET = os.environ.get("SESSION_SECRET", "")
if SESSION_SECRET and len(SESSION_SECRET) < 32:
    log.warning("SESSION_SECRET en az 32 karakter olmalı; üyelik kapalı.")
    SESSION_SECRET = ""
SUB = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


def enabled():
    return bool(GOOGLE_CLIENT_ID and len(SESSION_SECRET) >= 32)


def test_login_allowed():
    return os.environ.get("ACCOUNT_TEST_LOGIN") == "1" and not ON_VERCEL


def verify_google_token(credential):
    try:
        from google.oauth2 import id_token
        from google.auth.transport import requests as google_requests
        info = id_token.verify_oauth2_token(credential, google_requests.Request(), GOOGLE_CLIENT_ID)
        if info.get("iss") not in ("accounts.google.com", "https://accounts.google.com"):
            raise ValueError("Geçersiz sağlayıcı")
        return info
    except Exception as exc:
        raise ValueError("Google girişi doğrulanamadı.") from exc


def valid_sub(sub):
    return isinstance(sub, str) and bool(SUB.fullmatch(sub))


def save_profile(info):
    sub = info.get("sub")
    if not valid_sub(sub):
        raise ValueError("Geçersiz kullanıcı kimliği")
    path = f"users/{sub}/profile.json"
    old = storage.read(path, {})
    profile = {"sub": sub, "email": info.get("email", ""), "name": info.get("name", ""),
               "picture": info.get("picture", ""), "created": old.get("created", int(time.time() * 1000)),
               "ver": old.get("ver", 1)}
    if not storage.write(path, profile):
        raise OSError("Kullanıcı kaydedilemedi.")
    return profile


def login(profile):
    session.clear()
    session.permanent = True
    session["uid"] = profile["sub"]
    session["ver"] = profile["ver"]
    g.account_user = profile


def current_user():
    if "account_user" in g:
        return g.account_user
    uid = session.get("uid")
    user = storage.read(f"users/{uid}/profile.json") if valid_sub(uid) else None
    if not isinstance(user, dict) or user.get("ver") != session.get("ver"):
        session.clear()
        user = None
    g.account_user = user
    return user


def public_user(user):
    return {key: user.get(key, "") for key in ("name", "email", "picture")}
