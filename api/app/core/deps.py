"""Request dependencies: authentication, CSRF, settings, database session."""

from __future__ import annotations

from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy.orm import Session as DbSession

from app.config import Settings, get_settings
from app.core.cookies import ACCESS_COOKIE, CSRF_COOKIE
from app.core.errors import AppError
from app.core.security import (
    constant_time_equals,
    csrf_fingerprint,
    decode_access_token,
)
from app.db import get_db
from app.models import Session as SessionModel
from app.models import User, utcnow

SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})

SettingsDep = Annotated[Settings, Depends(get_settings)]
DbDep = Annotated[DbSession, Depends(get_db)]


def _unauthorized() -> AppError:
    return AppError(401, "unauthorized", "Authentication is required.")


def require_csrf(request: Request, payload: dict) -> None:
    """Double-submit check, bound to the signed access token.

    The header must match the CSRF cookie *and* the fingerprint recorded in
    the access token, so an attacker who can plant a cookie but not mint a
    token still fails.
    """
    if request.method in SAFE_METHODS:
        return

    header_token = request.headers.get("x-csrf-token", "")
    cookie_token = request.cookies.get(CSRF_COOKIE, "")
    if not header_token or not cookie_token:
        raise AppError(403, "csrf_failed", "This action is not allowed.")
    if not constant_time_equals(header_token, cookie_token):
        raise AppError(403, "csrf_failed", "This action is not allowed.")
    if not constant_time_equals(csrf_fingerprint(header_token), payload.get("csrf", "")):
        raise AppError(403, "csrf_failed", "This action is not allowed.")


def get_current_user(
    request: Request, db: DbDep, settings: SettingsDep
) -> User:
    token = request.cookies.get(ACCESS_COOKIE)
    if not token:
        raise _unauthorized()

    payload = decode_access_token(token, settings)
    if payload is None:
        raise _unauthorized()

    require_csrf(request, payload)

    session = db.get(SessionModel, payload["sid"])
    if session is None or session.revoked_at is not None:
        raise _unauthorized()
    if session.expires_at <= utcnow():
        raise _unauthorized()

    user = db.get(User, payload["sub"])
    if user is None or not user.is_active or user.id != session.user_id:
        raise _unauthorized()
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]
