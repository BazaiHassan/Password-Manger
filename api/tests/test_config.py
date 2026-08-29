from __future__ import annotations

import base64
import secrets

import pytest
from pydantic import SecretStr

from app.config import SecretConfigurationError, Settings


def _valid_key() -> str:
    return base64.b64encode(secrets.token_bytes(32)).decode()


def _settings(**overrides: str) -> Settings:
    values = {
        "db_encryption_key": _valid_key(),
        "jwt_secret": _valid_key(),
        "enumeration_secret": _valid_key(),
    }
    values.update(overrides)
    return Settings(**values)  # type: ignore[arg-type]


def test_valid_keys_decode_to_32_bytes() -> None:
    settings = _settings()
    settings.validate_secrets()
    assert len(settings.db_encryption_key_bytes) == 32
    assert len(settings.jwt_secret_bytes) == 32
    assert len(settings.enumeration_secret_bytes) == 32


@pytest.mark.parametrize(
    "bad_value",
    [
        "",
        "not-base64!!",
        base64.b64encode(secrets.token_bytes(16)).decode(),
        base64.b64encode(secrets.token_bytes(64)).decode(),
    ],
)
def test_short_or_malformed_keys_are_rejected(bad_value: str) -> None:
    with pytest.raises(SecretConfigurationError):
        _settings(db_encryption_key=bad_value).validate_secrets()


def test_error_message_never_echoes_the_secret() -> None:
    secret_looking_value = "SUPERSECRETVALUE!!"
    with pytest.raises(SecretConfigurationError) as excinfo:
        _settings(jwt_secret=secret_looking_value).validate_secrets()
    assert secret_looking_value not in str(excinfo.value)


def test_secrets_are_masked_in_repr() -> None:
    settings = _settings()
    rendered = repr(settings)
    assert settings.db_encryption_key.get_secret_value() not in rendered
    assert "**********" in rendered


def test_secret_str_wrapping_is_enforced() -> None:
    settings = _settings()
    assert isinstance(settings.jwt_secret, SecretStr)
