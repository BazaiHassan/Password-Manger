"""Authentication endpoints.

The server never sees the master password. It receives ``authHash`` — an HKDF
output of the Argon2id master key computed in the browser — and stores a
second Argon2id hash of that value. Everything else it holds for a user is
either public metadata or ciphertext it cannot open.
"""

from __future__ import annotations

import json
import time
from datetime import timedelta

from fastapi import APIRouter, Request, Response, status
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError

from app.core import audit
from app.core.cookies import (
    REFRESH_COOKIE,
    clear_session_cookies,
    set_session_cookies,
)
from app.core.deps import CurrentUser, DbDep, SettingsDep
from app.core.errors import AppError
from app.core.ratelimit import (
    clear_attempts,
    is_rate_limited,
    prune_expired,
    record_attempt,
    retry_after_seconds,
)
from app.core.security import (
    account_rate_limit_subject,
    auth_hash_needs_rehash,
    create_access_token,
    deterministic_fake_salt,
    generate_csrf_token,
    generate_refresh_token,
    hash_auth_value,
    hash_refresh_token,
    ip_rate_limit_subject,
    normalize_email,
    spend_dummy_verification,
    verify_auth_value,
)
from app.models import Session as SessionModel
from app.models import User, new_id, utcnow
from app.schemas.auth import (
    ChangePasswordRequest,
    LoginRequest,
    PreloginRequest,
    PreloginResponse,
    RegisterRequest,
    SessionResponse,
)
from app.schemas.common import KdfParams

router = APIRouter(prefix="/auth", tags=["auth"])

# Every credential-checking endpoint takes at least this long, so response
# time cannot reveal whether an account exists.
_MIN_RESPONSE_SECONDS = 0.25

_DEFAULT_KDF_PARAMS = KdfParams()


def _pad_response_time(started_at: float) -> None:
    elapsed = time.monotonic() - started_at
    if elapsed < _MIN_RESPONSE_SECONDS:
        time.sleep(_MIN_RESPONSE_SECONDS - elapsed)


def _find_user(db, email: str) -> User | None:
    return db.execute(
        select(User).where(User.email == normalize_email(email))
    ).scalar_one_or_none()


def _issue_session(
    db, response: Response, user: User, settings, replaces: SessionModel | None = None
) -> None:
    refresh_token = generate_refresh_token()
    csrf_token = generate_csrf_token()
    session = SessionModel(
        id=new_id(),
        user_id=user.id,
        refresh_token_hash=hash_refresh_token(refresh_token),
        family_id=replaces.family_id if replaces else new_id(),
        expires_at=utcnow() + timedelta(days=settings.refresh_token_ttl_days),
    )
    db.add(session)
    db.flush()

    access_token = create_access_token(
        user_id=user.id,
        session_id=session.id,
        csrf_token=csrf_token,
        settings=settings,
    )
    set_session_cookies(
        response,
        access_token=access_token,
        refresh_token=refresh_token,
        csrf_token=csrf_token,
        settings=settings,
    )


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    db: DbDep,
    settings: SettingsDep,
) -> dict[str, str]:
    if not settings.allow_registration:
        raise AppError(403, "registration_closed", "Registration is not open.")

    email = normalize_email(payload.email)
    user = User(
        id=new_id(),
        email=email,
        auth_hash=hash_auth_value(payload.auth_hash),
        kdf_salt=payload.kdf_salt,
        kdf_params_json=payload.kdf_params.model_dump_json(by_alias=True),
        protected_key=payload.protected_key,
        settings_json="{}",
    )
    db.add(user)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        # Same message and status whether the address is taken or not would be
        # ideal, but registration has to fail somehow; the wording never says
        # which address exists.
        raise AppError(409, "registration_failed", "This account cannot be created.") from exc

    _issue_session(db, response, user, settings)
    audit.record(db, request, audit.REGISTER, user.id)
    db.commit()
    return {"status": "created"}


@router.post("/prelogin")
def prelogin(
    payload: PreloginRequest, db: DbDep, settings: SettingsDep
) -> PreloginResponse:
    """Returns the KDF salt for an address.

    For an address with no account it returns a deterministic salt derived
    from a server secret, indistinguishable from a real one, so this endpoint
    cannot be used to enumerate users.
    """
    started_at = time.monotonic()
    user = _find_user(db, payload.email)
    if user is None:
        result = PreloginResponse(
            kdf_salt=deterministic_fake_salt(payload.email, settings),
            kdf_params=_DEFAULT_KDF_PARAMS,
        )
    else:
        result = PreloginResponse(
            kdf_salt=user.kdf_salt,
            kdf_params=KdfParams.model_validate(json.loads(user.kdf_params_json)),
        )
    _pad_response_time(started_at)
    return result


@router.post("/login")
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: DbDep,
    settings: SettingsDep,
) -> SessionResponse:
    started_at = time.monotonic()
    subjects = [
        ip_rate_limit_subject(audit.client_ip(request)),
        account_rate_limit_subject(payload.email, settings),
    ]

    prune_expired(db, settings)
    if is_rate_limited(db, subjects, settings):
        audit.record(db, request, audit.LOGIN_RATE_LIMITED)
        db.commit()
        _pad_response_time(started_at)
        raise AppError(429, "rate_limited", "Too many attempts. Try again later.")

    user = _find_user(db, payload.email)
    if user is None or not user.is_active:
        spend_dummy_verification()
        for subject in subjects:
            record_attempt(db, subject)
        audit.record(db, request, audit.LOGIN_FAILURE)
        db.commit()
        _pad_response_time(started_at)
        raise AppError(401, "invalid_credentials", "E-mail or master password is incorrect.")

    if not verify_auth_value(user.auth_hash, payload.auth_hash):
        for subject in subjects:
            record_attempt(db, subject)
        audit.record(db, request, audit.LOGIN_FAILURE, user.id)
        db.commit()
        _pad_response_time(started_at)
        raise AppError(401, "invalid_credentials", "E-mail or master password is incorrect.")

    if auth_hash_needs_rehash(user.auth_hash):
        user.auth_hash = hash_auth_value(payload.auth_hash)

    clear_attempts(db, subjects)
    _issue_session(db, response, user, settings)
    audit.record(db, request, audit.LOGIN_SUCCESS, user.id)
    db.commit()

    _pad_response_time(started_at)
    return SessionResponse(
        email=user.email,
        protected_key=user.protected_key,
        kdf_salt=user.kdf_salt,
        kdf_params=KdfParams.model_validate(json.loads(user.kdf_params_json)),
        max_attachment_bytes=settings.max_attachment_bytes,
    )


@router.post("/refresh")
def refresh(
    request: Request, response: Response, db: DbDep, settings: SettingsDep
) -> dict[str, str]:
    """Rotates the refresh token.

    A token that has already been rotated away is treated as theft: the whole
    session family is revoked rather than merely rejected.
    """
    token = request.cookies.get(REFRESH_COOKIE)
    if not token:
        raise AppError(401, "unauthorized", "Authentication is required.")

    token_hash = hash_refresh_token(token)
    session = db.execute(
        select(SessionModel).where(SessionModel.refresh_token_hash == token_hash)
    ).scalar_one_or_none()

    if session is None:
        clear_session_cookies(response, settings)
        raise AppError(401, "unauthorized", "Authentication is required.")

    if session.revoked_at is not None:
        db.execute(
            update(SessionModel)
            .where(
                SessionModel.family_id == session.family_id,
                SessionModel.revoked_at.is_(None),
            )
            .values(revoked_at=utcnow())
        )
        audit.record(db, request, audit.TOKEN_REUSE_DETECTED, session.user_id)
        db.commit()
        clear_session_cookies(response, settings)
        raise AppError(401, "unauthorized", "Authentication is required.")

    if session.expires_at <= utcnow():
        clear_session_cookies(response, settings)
        raise AppError(401, "unauthorized", "Authentication is required.")

    user = db.get(User, session.user_id)
    if user is None or not user.is_active:
        clear_session_cookies(response, settings)
        raise AppError(401, "unauthorized", "Authentication is required.")

    session.revoked_at = utcnow()
    _issue_session(db, response, user, settings, replaces=session)
    audit.record(db, request, audit.TOKEN_REFRESH, user.id)
    db.commit()
    return {"status": "refreshed"}


@router.post("/logout")
def logout(
    request: Request, response: Response, db: DbDep, settings: SettingsDep
) -> dict[str, str]:
    token = request.cookies.get(REFRESH_COOKIE)
    if token:
        session = db.execute(
            select(SessionModel).where(
                SessionModel.refresh_token_hash == hash_refresh_token(token)
            )
        ).scalar_one_or_none()
        if session is not None and session.revoked_at is None:
            db.execute(
                update(SessionModel)
                .where(
                    SessionModel.family_id == session.family_id,
                    SessionModel.revoked_at.is_(None),
                )
                .values(revoked_at=utcnow())
            )
            audit.record(db, request, audit.LOGOUT, session.user_id)
            db.commit()

    clear_session_cookies(response, settings)
    return {"status": "logged_out"}


@router.get("/session")
def current_session(user: CurrentUser, settings: SettingsDep) -> SessionResponse:
    """What the SPA needs to unlock after a reload: the sealed vault key.

    Handing this to an authenticated session is safe — it cannot be opened
    without the master password, which the server has never seen.
    """
    return SessionResponse(
        email=user.email,
        protected_key=user.protected_key,
        kdf_salt=user.kdf_salt,
        kdf_params=KdfParams.model_validate(json.loads(user.kdf_params_json)),
        max_attachment_bytes=settings.max_attachment_bytes,
    )


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    response: Response,
    user: CurrentUser,
    db: DbDep,
    settings: SettingsDep,
) -> dict[str, str]:
    """Re-seals the vault key under a new master password.

    Item ciphertext is untouched: the vault key itself does not change, only
    the envelope around it.
    """
    if not verify_auth_value(user.auth_hash, payload.current_auth_hash):
        audit.record(db, request, audit.LOGIN_FAILURE, user.id)
        db.commit()
        raise AppError(401, "invalid_credentials", "E-mail or master password is incorrect.")

    user.auth_hash = hash_auth_value(payload.new_auth_hash)
    user.kdf_salt = payload.new_kdf_salt
    user.kdf_params_json = payload.new_kdf_params.model_dump_json(by_alias=True)
    user.protected_key = payload.new_protected_key
    user.updated_at = utcnow()

    # Every other device must re-authenticate with the new password.
    db.execute(
        update(SessionModel)
        .where(SessionModel.user_id == user.id, SessionModel.revoked_at.is_(None))
        .values(revoked_at=utcnow())
    )
    _issue_session(db, response, user, settings)
    audit.record(db, request, audit.PASSWORD_CHANGED, user.id)
    db.commit()
    return {"status": "changed"}
