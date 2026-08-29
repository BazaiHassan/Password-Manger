"""Application settings, loaded from the environment only.

Two deliberate choices here:

* The three secrets are ``SecretStr``, so an accidental ``repr`` of the
  settings object, a stack trace, or a log line shows ``**********`` instead
  of key material.
* Their format is checked outside Pydantic, in :meth:`Settings.validate_secrets`.
  A Pydantic field validator would embed the rejected value in the
  ``ValidationError`` message, which is exactly what must never reach a log.
"""

from __future__ import annotations

import base64
from functools import lru_cache

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

_KEY_BYTES = 32


class SecretConfigurationError(RuntimeError):
    """Raised when a configured secret is missing or malformed.

    The message names the offending variable and never contains its value.
    """


def _decode_key(value: SecretStr, name: str) -> bytes:
    raw_text = value.get_secret_value()
    if not raw_text:
        raise SecretConfigurationError(f"{name} is empty")
    try:
        raw = base64.b64decode(raw_text, validate=True)
    except Exception as exc:  # noqa: BLE001 - must not echo the value
        raise SecretConfigurationError(f"{name} is not valid base64") from exc
    if len(raw) != _KEY_BYTES:
        raise SecretConfigurationError(
            f"{name} must decode to exactly {_KEY_BYTES} bytes "
            f"(generate one with: openssl rand -base64 32)"
        )
    return raw


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=None,
        extra="ignore",
        case_sensitive=False,
    )

    # --- secrets (base64 of 32 random bytes) ---
    db_encryption_key: SecretStr
    jwt_secret: SecretStr
    enumeration_secret: SecretStr

    # --- application ---
    db_path: str = "/data/vault.db"
    allow_registration: bool = True
    cookie_secure: bool = True
    access_token_ttl_minutes: int = Field(default=15, ge=1, le=1440)
    refresh_token_ttl_days: int = Field(default=14, ge=1, le=365)
    max_attachment_bytes: int = Field(default=5 * 1024 * 1024, ge=1024)
    login_rate_limit_attempts: int = Field(default=10, ge=1)
    login_rate_limit_window_seconds: int = Field(default=900, ge=1)
    log_level: str = "info"

    def validate_secrets(self) -> None:
        """Fails fast on a missing or malformed key. Call once at startup."""
        self.db_encryption_key_bytes
        self.jwt_secret_bytes
        self.enumeration_secret_bytes

    @property
    def db_encryption_key_bytes(self) -> bytes:
        return _decode_key(self.db_encryption_key, "DB_ENCRYPTION_KEY")

    @property
    def jwt_secret_bytes(self) -> bytes:
        return _decode_key(self.jwt_secret, "JWT_SECRET")

    @property
    def enumeration_secret_bytes(self) -> bytes:
        return _decode_key(self.enumeration_secret, "ENUMERATION_SECRET")


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    settings = Settings()  # type: ignore[call-arg]
    settings.validate_secrets()
    return settings
