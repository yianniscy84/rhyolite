"""Lightweight HMAC-signed cookie session auth for Rhyolite.

Enabled when both AUTH_USERNAME and AUTH_PASSWORD environment variables are set.
Uses only the Python standard library (zero extra dependencies or database).
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from typing import Any

from fastapi import Request, Response

COOKIE_NAME = "rhyolite_session"
DEFAULT_TTL_SECONDS = 60 * 60 * 24 * 7  # 7 days
REMEMBER_TTL_SECONDS = 60 * 60 * 24 * 30  # 30 days


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)


class AuthManager:
    def __init__(self) -> None:
        self.username: str = os.environ.get("AUTH_USERNAME", "").strip()
        self.password: str = os.environ.get("AUTH_PASSWORD", "")
        self.secret: bytes = (
            os.environ.get("AUTH_SECRET", "").strip() or secrets.token_urlsafe(32)
        ).encode("utf-8")
        self.cookie_secure: bool = os.environ.get("AUTH_COOKIE_SECURE", "").lower() in {
            "1",
            "true",
            "yes",
        }

    @property
    def enabled(self) -> bool:
        return bool(self.username and self.password)

    def verify_credentials(self, username: str, password: str) -> bool:
        if not self.enabled:
            return True
        user_ok = hmac.compare_digest(username.strip(), self.username)
        pass_ok = hmac.compare_digest(password, self.password)
        return user_ok and pass_ok

    def create_token(self, username: str, remember: bool = False) -> tuple[str, int]:
        ttl = REMEMBER_TTL_SECONDS if remember else DEFAULT_TTL_SECONDS
        payload = {"u": username, "exp": int(time.time()) + ttl}
        raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        body = _b64url_encode(raw)
        sig = hmac.new(self.secret, body.encode("ascii"), hashlib.sha256).digest()
        return f"{body}.{_b64url_encode(sig)}", ttl

    def verify_token(self, token: str | None) -> str | None:
        if not token or "." not in token:
            return None
        try:
            body, sig_b64 = token.split(".", 1)
            expected_sig = hmac.new(
                self.secret, body.encode("ascii"), hashlib.sha256
            ).digest()
            provided_sig = _b64url_decode(sig_b64)
            if not hmac.compare_digest(expected_sig, provided_sig):
                return None
            payload: dict[str, Any] = json.loads(_b64url_decode(body).decode("utf-8"))
            if int(payload.get("exp", 0)) < int(time.time()):
                return None
            user = payload.get("u")
            if isinstance(user, str) and hmac.compare_digest(user, self.username):
                return user
        except Exception:
            return None
        return None

    def current_user(self, request: Request) -> str | None:
        if not self.enabled:
            return None
        token = request.cookies.get(COOKIE_NAME)
        return self.verify_token(token)

    def is_authenticated(self, request: Request) -> bool:
        if not self.enabled:
            return True
        return self.current_user(request) is not None

    def set_session_cookie(self, response: Response, username: str, remember: bool = False) -> None:
        token, ttl = self.create_token(username, remember=remember)
        response.set_cookie(
            key=COOKIE_NAME,
            value=token,
            max_age=ttl,
            httponly=True,
            samesite="lax",
            secure=self.cookie_secure,
            path="/",
        )

    def clear_session_cookie(self, response: Response) -> None:
        response.delete_cookie(key=COOKIE_NAME, path="/")
