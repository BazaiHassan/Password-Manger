"""Session cookie handling.

Design points:

* Access and refresh tokens are ``HttpOnly``, so no script — including one
  injected through an XSS hole — can read them.
* ``SameSite=Strict`` on every cookie.
* The refresh cookie is scoped to ``/api/auth`` so it is not attached to
  ordinary vault requests; it only travels where it is actually used.
* The CSRF cookie is deliberately readable by script: the SPA has to copy it
  into the ``X-CSRF-Token`` header. It is not a credential on its own — the
  access token carries a hash of it, so a forged cookie does not match.
"""

from __future__ import annotations

from fastapi import Response

from app.config import Settings

ACCESS_COOKIE = "pm_access"
REFRESH_COOKIE = "pm_refresh"
CSRF_COOKIE = "pm_csrf"

API_PATH = "/api"
AUTH_PATH = "/api/auth"
# The CSRF cookie has to be readable by the SPA from any route it is on, so
# it is scoped to the whole site rather than to /api like the token cookies.
CSRF_PATH = "/"


def set_session_cookies(
    response: Response,
    *,
    access_token: str,
    refresh_token: str,
    csrf_token: str,
    settings: Settings,
) -> None:
    response.set_cookie(
        ACCESS_COOKIE,
        access_token,
        max_age=settings.access_token_ttl_minutes * 60,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="strict",
        path=API_PATH,
    )
    response.set_cookie(
        REFRESH_COOKIE,
        refresh_token,
        max_age=settings.refresh_token_ttl_days * 24 * 3600,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="strict",
        path=AUTH_PATH,
    )
    response.set_cookie(
        CSRF_COOKIE,
        csrf_token,
        max_age=settings.access_token_ttl_minutes * 60,
        httponly=False,
        secure=settings.cookie_secure,
        samesite="strict",
        path=CSRF_PATH,
    )


def clear_session_cookies(response: Response, settings: Settings) -> None:
    for name, path in (
        (ACCESS_COOKIE, API_PATH),
        (REFRESH_COOKIE, AUTH_PATH),
        (CSRF_COOKIE, CSRF_PATH),
    ):
        response.delete_cookie(
            name,
            path=path,
            httponly=name != CSRF_COOKIE,
            secure=settings.cookie_secure,
            samesite="strict",
        )
