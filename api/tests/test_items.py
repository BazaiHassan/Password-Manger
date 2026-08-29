from __future__ import annotations

import uuid

from tests.conftest import ciphertext, csrf_headers, register


def new_uuid() -> str:
    return str(uuid.uuid4())


def create_item(client, **overrides) -> dict:
    payload = {
        "id": new_uuid(),
        "type": "login",
        "folderId": None,
        "encryptedData": ciphertext(),
        "tagIds": [],
    }
    payload.update(overrides)
    response = client.post("/api/items", json=payload, headers=csrf_headers(client))
    assert response.status_code == 201, response.text
    return response.json()


def test_items_require_authentication(client) -> None:
    assert client.get("/api/items").status_code == 401


def test_create_and_read_back_an_item(client) -> None:
    register(client, email="crud@example.com")
    created = create_item(client)

    fetched = client.get(f"/api/items/{created['id']}")
    assert fetched.status_code == 200
    assert fetched.json()["encryptedData"] == created["encryptedData"]


def test_item_id_is_client_supplied_so_it_can_serve_as_aad(client) -> None:
    register(client, email="aad@example.com")
    chosen = new_uuid()
    created = create_item(client, id=chosen)
    assert created["id"] == chosen


def test_duplicate_item_id_is_rejected(client) -> None:
    register(client, email="dupitem@example.com")
    created = create_item(client)
    response = client.post(
        "/api/items",
        json={
            "id": created["id"],
            "type": "note",
            "folderId": None,
            "encryptedData": ciphertext(),
            "tagIds": [],
        },
        headers=csrf_headers(client),
    )
    assert response.status_code == 409


def test_plaintext_payload_is_refused(client) -> None:
    register(client, email="plainitem@example.com")
    response = client.post(
        "/api/items",
        json={
            "id": new_uuid(),
            "type": "login",
            "folderId": None,
            "encryptedData": '{"title":"my bank"}',
            "tagIds": [],
        },
        headers=csrf_headers(client),
    )
    assert response.status_code == 422


def test_unknown_item_type_is_refused(client) -> None:
    register(client, email="badtype@example.com")
    response = client.post(
        "/api/items",
        json={
            "id": new_uuid(),
            "type": "not-a-type",
            "folderId": None,
            "encryptedData": ciphertext(),
            "tagIds": [],
        },
        headers=csrf_headers(client),
    )
    assert response.status_code == 422


def test_update_records_a_history_version(client) -> None:
    register(client, email="hist@example.com")
    created = create_item(client)
    first_blob = created["encryptedData"]

    updated = client.put(
        f"/api/items/{created['id']}",
        json={"encryptedData": ciphertext()},
        headers=csrf_headers(client),
    )
    assert updated.status_code == 200

    history = client.get(f"/api/items/{created['id']}/history")
    assert history.status_code == 200
    assert [row["encryptedData"] for row in history.json()] == [first_blob]


def test_history_is_capped_at_twenty_versions(client) -> None:
    register(client, email="cap@example.com")
    created = create_item(client)

    for _ in range(25):
        client.put(
            f"/api/items/{created['id']}",
            json={"encryptedData": ciphertext()},
            headers=csrf_headers(client),
        )

    history = client.get(f"/api/items/{created['id']}/history").json()
    assert len(history) == 20


def test_delete_is_soft_and_restorable(client) -> None:
    register(client, email="soft@example.com")
    created = create_item(client)

    assert client.delete(
        f"/api/items/{created['id']}", headers=csrf_headers(client)
    ).status_code == 200
    assert client.get(f"/api/items/{created['id']}").json()["deletedAt"] is not None

    restored = client.post(
        f"/api/items/{created['id']}/restore", headers=csrf_headers(client)
    )
    assert restored.status_code == 200
    assert restored.json()["deletedAt"] is None


def test_purge_removes_the_item_for_good(client) -> None:
    register(client, email="purge@example.com")
    created = create_item(client)
    client.delete(f"/api/items/{created['id']}", headers=csrf_headers(client))

    assert client.delete(
        f"/api/items/{created['id']}/purge", headers=csrf_headers(client)
    ).status_code == 200
    assert client.get(f"/api/items/{created['id']}").status_code == 404


def test_since_filter_returns_only_recent_changes(client) -> None:
    register(client, email="since@example.com")
    create_item(client)
    marker = client.get("/api/items").json()["serverTime"]
    later = create_item(client)

    filtered = client.get("/api/items", params={"since": marker}).json()["items"]
    assert [row["id"] for row in filtered] == [later["id"]]


def test_one_account_cannot_read_another_accounts_item(client) -> None:
    register(client, email="owner@example.com")
    created = create_item(client)
    client.post("/api/auth/logout")

    register(client, email="intruder@example.com")
    assert client.get(f"/api/items/{created['id']}").status_code == 404
    assert client.delete(
        f"/api/items/{created['id']}", headers=csrf_headers(client)
    ).status_code == 404


def test_write_without_csrf_header_is_refused(client) -> None:
    register(client, email="nocsrf@example.com")
    response = client.post(
        "/api/items",
        json={
            "id": new_uuid(),
            "type": "login",
            "folderId": None,
            "encryptedData": ciphertext(),
            "tagIds": [],
        },
    )
    assert response.status_code == 403
