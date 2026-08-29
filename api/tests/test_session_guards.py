"""Session validation paths that the happy-path tests never reach."""

from __future__ import annotations

from datetime import timedelta

import jwt
from sqlalchemy import select

from app.core.security import create_access_token, generate_csrf_token
from app.db import get_session_factory
from app.models import Session as SessionModel
from app.models import User, utcnow
from tests.conftest import register


def _only_session(db) -> SessionModel:
    return db.execute(select(SessionModel)).scalars().one()


def test_expired_session_is_rejected(client) -> None:
    register(client, email="expired@example.com")

    with get_session_factory()() as db:
        session = _only_session(db)
        session.expires_at = utcnow() - timedelta(seconds=1)
        db.commit()

    assert client.get("/api/auth/session").status_code == 401


def test_revoked_session_is_rejected(client) -> None:
    register(client, email="revoked@example.com")

    with get_session_factory()() as db:
        session = _only_session(db)
        session.revoked_at = utcnow()
        db.commit()

    assert client.get("/api/auth/session").status_code == 401


def test_deactivated_account_is_rejected(client) -> None:
    register(client, email="inactive@example.com")

    with get_session_factory()() as db:
        user = db.execute(select(User)).scalars().one()
        user.is_active = False
        db.commit()

    assert client.get("/api/auth/session").status_code == 401
    assert client.get("/api/items").status_code == 401


def test_token_signed_with_another_key_is_rejected(client, settings) -> None:
    register(client, email="forged@example.com")

    with get_session_factory()() as db:
        session = _only_session(db)
        forged = jwt.encode(
            {
                "sub": session.user_id,
                "sid": session.id,
                "csrf": "x",
                "typ": "access",
                "iat": int(utcnow().timestamp()),
                "exp": int((utcnow() + timedelta(minutes=5)).timestamp()),
            },
            b"an attacker's key, not the server's",
            algorithm="HS256",
        )

    client.cookies.set("pm_access", forged, path="/api")
    assert client.get("/api/auth/session").status_code == 401


def test_token_pointing_at_a_deleted_session_is_rejected(client, settings) -> None:
    register(client, email="ghostsession@example.com")

    csrf = generate_csrf_token()
    orphan = create_access_token(
        user_id="00000000-0000-4000-8000-000000000000",
        session_id="00000000-0000-4000-8000-000000000001",
        csrf_token=csrf,
        settings=settings,
    )
    client.cookies.set("pm_access", orphan, path="/api")
    assert client.get("/api/auth/session").status_code == 401


def test_request_without_an_access_cookie_is_rejected(client) -> None:
    register(client, email="nocookie@example.com")
    client.cookies.delete("pm_access", path="/api")
    assert client.get("/api/auth/session").status_code == 401


def test_a_session_belonging_to_another_user_is_rejected(client, settings) -> None:
    """The token's subject and its session must agree on who is signed in."""
    register(client, email="owner-a@example.com")
    client.post("/api/auth/logout")
    register(client, email="owner-b@example.com")

    with get_session_factory()() as db:
        session_b = db.execute(
            select(SessionModel)
            .join(User, User.id == SessionModel.user_id)
            .where(User.email == "owner-b@example.com")
        ).scalars().first()
        user_a = db.execute(
            select(User).where(User.email == "owner-a@example.com")
        ).scalars().one()

        csrf = client.cookies.get("pm_csrf") or generate_csrf_token()
        mismatched = create_access_token(
            user_id=user_a.id,
            session_id=session_b.id,
            csrf_token=csrf,
            settings=settings,
        )

    client.cookies.set("pm_access", mismatched, path="/api")
    assert client.get("/api/auth/session").status_code == 401
