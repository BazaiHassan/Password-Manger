"""Server-side cryptographic operations.

Nothing here invents a construction: Argon2id comes from ``argon2-cffi``
(the reference implementation), HMAC/SHA-256 from the standard library, and
JWT signing from PyJWT.

What the server hashes is **not** the master password. The browser derives
``authHash = HKDF-SHA256(masterKey, info="pm:v1:server-authentication")`` and
sends that. It is already a full-entropy 256-bit value, so the second Argon2id
pass applied here is defence in depth — it stops a stolen database row from
being replayed as a credential — rather than the primary work factor. That is
why its parameters are lighter than the browser's: guessing a 256-bit input is
infeasible regardless of the cost setting.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
import unicodedata
from datetime import UTC, datetime, timedelta
from typing import Any, Final

import jwt
from argon2 import PasswordHasher, Type
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

from app.config import Settings

# OWASP's minimum recommended Argon2id profile, applied to a value that is
# already 256 bits of entropy.
_SERVER_ARGON2 = PasswordHasher(
    time_cost=2,
    memory_cost=19 * 1024,
    parallelism=1,
    hash_len=32,
    salt_len=16,
    type=Type.ID,
)

# Hashing a throwaway value so an unknown e-mail costs the same as a known one.
_DUMMY_HASH: Final[str] = _SERVER_ARGON2.hash("unused-placeholder-for-timing")

ACCESS_TOKEN_TYPE: Final[str] = "access"
_JWT_ALGORITHM: Final[str] = "HS256"


# --------------------------------------------------------------------------
# e-mail handling
# --------------------------------------------------------------------------

def normalize_email(email: str) -> str:
    """Case-folds and NFKC-normalises an address for lookup and hashing.

    Two spellings of the same address must resolve to the same account, and
    must produce the same deterministic salt in the anti-enumeration path.
    """
    return unicodedata.normalize("NFKC", email).strip().casefold()


# --------------------------------------------------------------------------
# authentication hash
# --------------------------------------------------------------------------

def hash_auth_value(auth_hash_b64: str) -> str:
    return _SERVER_ARGON2.hash(auth_hash_b64)


def verify_auth_value(stored: str, auth_hash_b64: str) -> bool:
    try:
        return _SERVER_ARGON2.verify(stored, auth_hash_b64)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def spend_dummy_verification() -> None:
    """Burns the same work as a real verification, for unknown accounts."""
    try:
        _SERVER_ARGON2.verify(_DUMMY_HASH, "wrong")
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        pass


def auth_hash_needs_rehash(stored: str) -> bool:
    try:
        return _SERVER_ARGON2.check_needs_rehash(stored)
    except InvalidHashError:
        return True


# --------------------------------------------------------------------------
# anti-enumeration salt
# --------------------------------------------------------------------------

def deterministic_fake_salt(email: str, settings: Settings) -> str:
    """A stable, unpredictable salt for an address that has no account.

    Same address always yields the same value, so an attacker cannot tell a
    real salt from a manufactured one by asking twice.
    """
    digest = hmac.new(
        settings.enumeration_secret_bytes,
        normalize_email(email).encode("utf-8"),
        hashlib.sha256,
    ).digest()
    return base64.b64encode(digest[:16]).decode("ascii")


# --------------------------------------------------------------------------
# tokens
# --------------------------------------------------------------------------

def generate_refresh_token() -> str:
    return secrets.token_urlsafe(48)


def hash_refresh_token(token: str) -> str:
    return hashlib.sha256(token.encode("ascii")).hexdigest()


def generate_csrf_token() -> str:
    return secrets.token_urlsafe(32)


def csrf_fingerprint(token: str) -> str:
    return hashlib.sha256(token.encode("ascii")).hexdigest()


def constant_time_equals(left: str, right: str) -> bool:
    return hmac.compare_digest(left, right)


def create_access_token(
    *, user_id: str, session_id: str, csrf_token: str, settings: Settings
) -> str:
    """Signs a short-lived access token.

    The CSRF token's fingerprint is a claim, so the double-submit check
    compares the request header against the signed token rather than against
    another cookie an attacker might be able to set.
    """
    now = datetime.now(UTC)
    payload = {
        "sub": user_id,
        "sid": session_id,
        "csrf": csrf_fingerprint(csrf_token),
        "typ": ACCESS_TOKEN_TYPE,
        "iat": int(now.timestamp()),
        "exp": int(
            (now + timedelta(minutes=settings.access_token_ttl_minutes)).timestamp()
        ),
    }
    return jwt.encode(payload, settings.jwt_secret_bytes, algorithm=_JWT_ALGORITHM)


def decode_access_token(token: str, settings: Settings) -> dict[str, Any] | None:
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret_bytes,
            algorithms=[_JWT_ALGORITHM],
            options={"require": ["exp", "iat", "sub", "sid", "csrf", "typ"]},
        )
    except jwt.PyJWTError:
        return None
    if payload.get("typ") != ACCESS_TOKEN_TYPE:
        return None
    return payload


def account_rate_limit_subject(email: str, settings: Settings) -> str:
    """Throttling key for an account, hashed so the table lists no addresses."""
    digest = hmac.new(
        settings.enumeration_secret_bytes,
        b"ratelimit:" + normalize_email(email).encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return f"account:{digest[:40]}"


def ip_rate_limit_subject(ip: str | None) -> str:
    return f"ip:{ip or 'unknown'}"
