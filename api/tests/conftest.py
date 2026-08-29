"""Test fixtures.

Every run uses a throwaway SQLCipher database with throwaway keys, generated
here so no test ever depends on a developer's real .env.
"""

from __future__ import annotations

import base64
import os
import secrets
import tempfile

_TMP_DIR = tempfile.mkdtemp(prefix="pm-tests-")


def _key() -> str:
    return base64.b64encode(secrets.token_bytes(32)).decode()


os.environ.setdefault("DB_ENCRYPTION_KEY", _key())
os.environ.setdefault("JWT_SECRET", _key())
os.environ.setdefault("ENUMERATION_SECRET", _key())
os.environ["DB_PATH"] = os.path.join(_TMP_DIR, "test-vault.db")
os.environ["COOKIE_SECURE"] = "false"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.db import get_engine  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models import Base  # noqa: E402

DB_FILE = os.environ["DB_PATH"]


@pytest.fixture(scope="session", autouse=True)
def _schema() -> None:
    Base.metadata.create_all(get_engine())


@pytest.fixture(autouse=True)
def _clean_tables():
    yield
    engine = get_engine()
    with engine.begin() as connection:
        for table in reversed(Base.metadata.sorted_tables):
            connection.execute(table.delete())


@pytest.fixture
def settings():
    return get_settings()


@pytest.fixture
def client() -> TestClient:
    with TestClient(create_app()) as test_client:
        yield test_client


# --------------------------------------------------------------------------
# helpers producing well-formed client-side crypto material
# --------------------------------------------------------------------------

def b64_key(seed: bytes | None = None) -> str:
    return base64.b64encode(seed or secrets.token_bytes(32)).decode()


def b64_salt(seed: bytes | None = None) -> str:
    return base64.b64encode(seed or secrets.token_bytes(16)).decode()


def ciphertext(payload_size: int = 48) -> str:
    iv = base64.b64encode(secrets.token_bytes(12)).decode()
    body = base64.b64encode(secrets.token_bytes(payload_size)).decode()
    return f"v1.{iv}.{body}"


def registration_payload(email: str = "user@example.test", **overrides) -> dict:
    payload = {
        "email": email,
        "authHash": b64_key(),
        "kdfSalt": b64_salt(),
        "kdfParams": {"alg": "argon2id", "v": 19, "m": 65536, "t": 3, "p": 1, "len": 32},
        "protectedKey": ciphertext(),
    }
    payload.update(overrides)
    return payload


def register(client: TestClient, **overrides) -> dict:
    payload = registration_payload(**overrides)
    response = client.post("/api/auth/register", json=payload)
    assert response.status_code == 201, response.text
    return payload


def csrf_headers(client: TestClient) -> dict[str, str]:
    return {"X-CSRF-Token": client.cookies.get("pm_csrf", "")}
