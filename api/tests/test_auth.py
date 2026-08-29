from __future__ import annotations

import pytest

from tests.conftest import (
    b64_key,
    b64_salt,
    ciphertext,
    csrf_headers,
    register,
    registration_payload,
)


def test_register_creates_a_session(client) -> None:
    register(client)
    assert client.cookies.get("pm_access")
    assert client.cookies.get("pm_refresh")
    assert client.cookies.get("pm_csrf")


def test_register_rejects_a_duplicate_address(client) -> None:
    payload = register(client, email="dup@example.test")
    response = client.post("/api/auth/register", json=payload)
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "registration_failed"


def test_register_rejects_weak_kdf_parameters(client) -> None:
    response = client.post(
        "/api/auth/register",
        json={
            "email": "weak@example.test",
            "authHash": b64_key(),
            "kdfSalt": b64_salt(),
            "kdfParams": {"alg": "argon2id", "v": 19, "m": 1024, "t": 1, "p": 1, "len": 32},
            "protectedKey": ciphertext(),
        },
    )
    assert response.status_code == 422


def test_register_rejects_a_protected_key_that_is_not_ciphertext(client) -> None:
    response = client.post(
        "/api/auth/register",
        json={
            "email": "plain@example.test",
            "authHash": b64_key(),
            "kdfSalt": b64_salt(),
            "kdfParams": {"alg": "argon2id", "v": 19, "m": 65536, "t": 3, "p": 1, "len": 32},
            "protectedKey": "hunter2",
        },
    )
    assert response.status_code == 422


def test_prelogin_returns_the_real_salt_for_a_known_account(client) -> None:
    payload = register(client, email="known@example.test")
    response = client.post("/api/auth/prelogin", json={"email": "known@example.test"})
    assert response.status_code == 200
    assert response.json()["kdfSalt"] == payload["kdfSalt"]


def test_prelogin_hides_whether_an_account_exists(client) -> None:
    register(client, email="known2@example.test")
    known = client.post("/api/auth/prelogin", json={"email": "known2@example.test"})
    unknown = client.post("/api/auth/prelogin", json={"email": "nobody@example.test"})

    assert unknown.status_code == known.status_code == 200
    assert set(unknown.json()) == set(known.json())
    assert unknown.json()["kdfParams"] == known.json()["kdfParams"]
    assert len(unknown.json()["kdfSalt"]) == len(known.json()["kdfSalt"])


def test_prelogin_fake_salt_is_stable_for_the_same_address(client) -> None:
    first = client.post("/api/auth/prelogin", json={"email": "ghost@example.test"})
    second = client.post("/api/auth/prelogin", json={"email": "ghost@example.test"})
    assert first.json()["kdfSalt"] == second.json()["kdfSalt"]


def test_prelogin_fake_salts_differ_between_addresses(client) -> None:
    one = client.post("/api/auth/prelogin", json={"email": "a@example.test"})
    two = client.post("/api/auth/prelogin", json={"email": "b@example.test"})
    assert one.json()["kdfSalt"] != two.json()["kdfSalt"]


def test_login_returns_the_protected_key(client) -> None:
    payload = register(client, email="login@example.test")
    client.post("/api/auth/logout")

    response = client.post(
        "/api/auth/login",
        json={"email": "login@example.test", "authHash": payload["authHash"]},
    )
    assert response.status_code == 200
    assert response.json()["protectedKey"] == payload["protectedKey"]
    assert response.json()["kdfSalt"] == payload["kdfSalt"]


def test_login_with_a_wrong_auth_hash_is_rejected(client) -> None:
    register(client, email="wrong@example.test")
    client.post("/api/auth/logout")

    response = client.post(
        "/api/auth/login",
        json={"email": "wrong@example.test", "authHash": b64_key()},
    )
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "invalid_credentials"


def test_login_failure_message_is_identical_for_unknown_accounts(client) -> None:
    register(client, email="real@example.test")
    client.post("/api/auth/logout")

    unknown = client.post(
        "/api/auth/login", json={"email": "ghost@example.test", "authHash": b64_key()}
    )
    wrong = client.post(
        "/api/auth/login", json={"email": "real@example.test", "authHash": b64_key()}
    )
    assert unknown.status_code == wrong.status_code == 401
    assert unknown.json() == wrong.json()


def test_login_never_echoes_the_auth_hash(client) -> None:
    payload = register(client, email="echo@example.test")
    client.post("/api/auth/logout")
    response = client.post(
        "/api/auth/login",
        json={"email": "echo@example.test", "authHash": payload["authHash"]},
    )
    assert payload["authHash"] not in response.text


def test_session_endpoint_requires_authentication(client) -> None:
    assert client.get("/api/auth/session").status_code == 401


def test_session_endpoint_returns_the_sealed_vault_key(client) -> None:
    payload = register(client, email="sess@example.test")
    response = client.get("/api/auth/session")
    assert response.status_code == 200
    assert response.json()["protectedKey"] == payload["protectedKey"]


def test_refresh_rotates_the_token(client) -> None:
    register(client, email="rot@example.test")
    first_refresh = client.cookies.get("pm_refresh")

    response = client.post("/api/auth/refresh")
    assert response.status_code == 200
    assert client.cookies.get("pm_refresh") != first_refresh


def test_replaying_an_old_refresh_token_kills_the_family(client) -> None:
    register(client, email="reuse@example.test")
    stolen = client.cookies.get("pm_refresh")

    assert client.post("/api/auth/refresh").status_code == 200

    client.cookies.set("pm_refresh", stolen, path="/api/auth")
    replay = client.post("/api/auth/refresh")
    assert replay.status_code == 401

    # The rotated-to token is revoked as well: the whole family is gone.
    assert client.post("/api/auth/refresh").status_code == 401


def test_logout_revokes_the_session(client) -> None:
    register(client, email="out@example.test")
    assert client.post("/api/auth/logout").status_code == 200
    assert client.get("/api/auth/session").status_code == 401


def test_expired_or_forged_access_token_is_rejected(client) -> None:
    register(client, email="forge@example.test")
    client.cookies.set("pm_access", "not.a.token", path="/api")
    assert client.get("/api/auth/session").status_code == 401


def test_state_changing_request_requires_the_csrf_header(client) -> None:
    payload = register(client, email="csrf@example.test")
    response = client.post(
        "/api/auth/change-password",
        json={
            "currentAuthHash": payload["authHash"],
            "newAuthHash": b64_key(),
            "newKdfSalt": b64_salt(),
            "newKdfParams": payload["kdfParams"],
            "newProtectedKey": ciphertext(),
        },
    )
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "csrf_failed"


def test_csrf_header_that_does_not_match_the_cookie_is_rejected(client) -> None:
    payload = register(client, email="csrf2@example.test")
    response = client.post(
        "/api/auth/change-password",
        headers={"X-CSRF-Token": "attacker-supplied-value"},
        json={
            "currentAuthHash": payload["authHash"],
            "newAuthHash": b64_key(),
            "newKdfSalt": b64_salt(),
            "newKdfParams": payload["kdfParams"],
            "newProtectedKey": ciphertext(),
        },
    )
    assert response.status_code == 403


def test_change_password_reseals_the_vault_key_and_revokes_sessions(client) -> None:
    payload = register(client, email="chg@example.test")
    new_auth_hash = b64_key()
    new_protected_key = ciphertext()

    response = client.post(
        "/api/auth/change-password",
        headers=csrf_headers(client),
        json={
            "currentAuthHash": payload["authHash"],
            "newAuthHash": new_auth_hash,
            "newKdfSalt": b64_salt(),
            "newKdfParams": payload["kdfParams"],
            "newProtectedKey": new_protected_key,
        },
    )
    assert response.status_code == 200

    client.post("/api/auth/logout")
    old = client.post(
        "/api/auth/login",
        json={"email": "chg@example.test", "authHash": payload["authHash"]},
    )
    assert old.status_code == 401

    new = client.post(
        "/api/auth/login",
        json={"email": "chg@example.test", "authHash": new_auth_hash},
    )
    assert new.status_code == 200
    assert new.json()["protectedKey"] == new_protected_key


def test_change_password_requires_the_current_credential(client) -> None:
    payload = register(client, email="chg2@example.test")
    response = client.post(
        "/api/auth/change-password",
        headers=csrf_headers(client),
        json={
            "currentAuthHash": b64_key(),
            "newAuthHash": b64_key(),
            "newKdfSalt": b64_salt(),
            "newKdfParams": payload["kdfParams"],
            "newProtectedKey": ciphertext(),
        },
    )
    assert response.status_code == 401


@pytest.mark.parametrize("attempts", [12])
def test_login_is_rate_limited(client, attempts: int) -> None:
    register(client, email="limit@example.test")
    client.post("/api/auth/logout")

    statuses = []
    for _ in range(attempts):
        statuses.append(
            client.post(
                "/api/auth/login",
                json={"email": "limit@example.test", "authHash": b64_key()},
            ).status_code
        )

    assert 429 in statuses
    assert statuses.index(429) >= 10


def test_csrf_cookie_is_readable_from_every_route(client) -> None:
    """The SPA lives at /vault and has to read this cookie from there.

    Scoping it to /api would make document.cookie return nothing outside the
    API path, and every write would fail the double-submit check.
    """
    response = client.post(
        "/api/auth/register", json=registration_payload(email="cookiepath@example.com")
    )
    assert response.status_code == 201

    cookies = response.headers.get_list("set-cookie")
    csrf = next(value for value in cookies if value.startswith("pm_csrf="))
    access = next(value for value in cookies if value.startswith("pm_access="))
    refresh = next(value for value in cookies if value.startswith("pm_refresh="))

    assert "Path=/;" in csrf or csrf.rstrip().endswith("Path=/")
    assert "HttpOnly" not in csrf
    assert "Path=/api" in access and "HttpOnly" in access
    assert "Path=/api/auth" in refresh and "HttpOnly" in refresh
    for cookie in (csrf, access, refresh):
        assert "SameSite=strict" in cookie.lower().replace("samesite=strict", "SameSite=strict") or "samesite=strict" in cookie.lower()
