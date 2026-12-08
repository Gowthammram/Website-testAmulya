"""Lightweight multi-user authentication & private guest-space helpers.

Uses Python's built-in scrypt KDF + SHA-256 session tokens stored in HttpOnly
cookies so every visitor gets isolated data whether signed in or browsing as
a guest.
"""
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import re
import secrets

from fastapi import Request, Response

from app.models import db

SESSION_COOKIE = "amulya_session"
GUEST_COOKIE = "amulya_guest"
SESSION_TTL_DAYS = 30
GUEST_TTL_DAYS = 90
GUEST_TOKEN_RE = re.compile(r"^[A-Za-z0-9_-]{16,64}$")


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1)
    return f"scrypt${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, salt_hex, hash_hex = stored_hash.split("$", 2)
        if scheme != "scrypt":
            return False
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(hash_hex)
    except (ValueError, TypeError):
        return False
    actual = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1)
    return hmac.compare_digest(actual, expected)


def hash_session_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def public_user(row: dict | None) -> dict | None:
    if row is None:
        return None
    return {
        "id": row["id"],
        "username": row["username"],
        "display_name": row.get("display_name"),
        "created_at": row["created_at"],
    }


def _is_https(request: Request) -> bool:
    forwarded = request.headers.get("x-forwarded-proto", "").split(",")[0].strip().lower()
    return request.url.scheme == "https" or forwarded == "https"


def set_session_cookie(response: Response, request: Request, raw_token: str) -> None:
    response.set_cookie(
        key=SESSION_COOKIE,
        value=raw_token,
        max_age=SESSION_TTL_DAYS * 86400,
        httponly=True,
        samesite="lax",
        secure=_is_https(request),
        path="/",
    )


def clear_session_cookie(response: Response, request: Request) -> None:
    response.delete_cookie(key=SESSION_COOKIE, path="/", samesite="lax", secure=_is_https(request))


def set_guest_cookie(response: Response, request: Request, guest_token: str) -> None:
    response.set_cookie(
        key=GUEST_COOKIE,
        value=guest_token,
        max_age=GUEST_TTL_DAYS * 86400,
        httponly=True,
        samesite="lax",
        secure=_is_https(request),
        path="/",
    )


def clear_guest_cookie(response: Response, request: Request) -> None:
    response.delete_cookie(key=GUEST_COOKIE, path="/", samesite="lax", secure=_is_https(request))


def extract_session_token(request: Request) -> str | None:
    cookie_token = request.cookies.get(SESSION_COOKIE)
    if cookie_token:
        return cookie_token
    auth_header = request.headers.get("authorization", "")
    if auth_header.lower().startswith("bearer "):
        return auth_header[7:].strip() or None
    return None


def resolve_owner(request: Request, db_path: str) -> tuple[str, dict | None, str | None]:
    """Return (owner_id, public_user_or_none, new_guest_token_to_set)."""
    session_token = extract_session_token(request)
    if session_token:
        user = db.get_session_user(db_path, hash_session_token(session_token))
        if user:
            return f"user:{user['id']}", public_user(user), None

    guest_token = request.cookies.get(GUEST_COOKIE, "")
    if guest_token and GUEST_TOKEN_RE.match(guest_token):
        return f"guest:{guest_token}", None, None

    fresh_guest = secrets.token_urlsafe(18)
    return f"guest:{fresh_guest}", None, fresh_guest


def new_session_for_user(db_path: str, user_id: str) -> str:
    raw_token = secrets.token_urlsafe(32)
    expires_at = (datetime.now(timezone.utc) + timedelta(days=SESSION_TTL_DAYS)).isoformat(
        timespec="seconds"
    )
    db.create_session(db_path, user_id, hash_session_token(raw_token), expires_at)
    return raw_token
