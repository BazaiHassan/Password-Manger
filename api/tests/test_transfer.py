"""Full round trip: register, create, export, wipe, import, read back."""

from __future__ import annotations

import uuid

from tests.conftest import ciphertext, csrf_headers, register


def new_uuid() -> str:
    return str(uuid.uuid4())


def test_export_import_cycle_restores_everything(client) -> None:
    register(client, email="cycle@example.com")
    headers = csrf_headers(client)

    folder = client.post(
        "/api/folders",
        json={"id": new_uuid(), "encryptedName": ciphertext(), "parentId": None, "position": 0},
        headers=headers,
    ).json()
    tag = client.post(
        "/api/tags",
        json={"id": new_uuid(), "encryptedName": ciphertext(), "color": "green"},
        headers=headers,
    ).json()
    item = client.post(
        "/api/items",
        json={
            "id": new_uuid(),
            "type": "card",
            "folderId": folder["id"],
            "encryptedData": ciphertext(),
            "tagIds": [tag["id"]],
        },
        headers=headers,
    ).json()

    bundle = client.get("/api/export").json()
    assert bundle["format"] == "passwordmanager-export"
    assert len(bundle["items"]) == 1
    assert bundle["protectedKey"].startswith("v1.")

    client.delete(f"/api/items/{item['id']}", headers=headers)
    client.delete(f"/api/items/{item['id']}/purge", headers=headers)
    client.delete(f"/api/folders/{folder['id']}", headers=headers)
    client.delete(f"/api/tags/{tag['id']}", headers=headers)
    assert client.get("/api/items").json()["items"] == []

    result = client.post(
        "/api/import",
        json={
            "folders": [
                {
                    "id": folder["id"],
                    "encryptedName": folder["encryptedName"],
                    "parentId": None,
                    "position": 0,
                }
            ],
            "tags": [
                {
                    "id": tag["id"],
                    "encryptedName": tag["encryptedName"],
                    "color": tag["color"],
                }
            ],
            "items": [
                {
                    "id": item["id"],
                    "type": item["type"],
                    "folderId": item["folderId"],
                    "encryptedData": item["encryptedData"],
                    "tagIds": item["tagIds"],
                }
            ],
        },
        headers=headers,
    )
    assert result.status_code == 200
    assert result.json() == {
        "foldersCreated": 1,
        "tagsCreated": 1,
        "itemsCreated": 1,
        "skipped": 0,
    }

    restored = client.get(f"/api/items/{item['id']}").json()
    assert restored["encryptedData"] == item["encryptedData"]
    assert restored["tagIds"] == [tag["id"]]


def test_reimporting_the_same_bundle_changes_nothing(client) -> None:
    register(client, email="idem@example.com")
    headers = csrf_headers(client)
    item = client.post(
        "/api/items",
        json={
            "id": new_uuid(),
            "type": "note",
            "folderId": None,
            "encryptedData": ciphertext(),
            "tagIds": [],
        },
        headers=headers,
    ).json()

    payload = {
        "folders": [],
        "tags": [],
        "items": [
            {
                "id": item["id"],
                "type": item["type"],
                "folderId": None,
                "encryptedData": item["encryptedData"],
                "tagIds": [],
            }
        ],
    }
    result = client.post("/api/import", json=payload, headers=headers).json()
    assert result["itemsCreated"] == 0
    assert result["skipped"] == 1


def test_export_requires_authentication(client) -> None:
    assert client.get("/api/export").status_code == 401


def test_attachment_round_trip_and_size_limit(client, settings) -> None:
    register(client, email="attach@example.com")
    headers = csrf_headers(client)
    item = client.post(
        "/api/items",
        json={
            "id": new_uuid(),
            "type": "document",
            "folderId": None,
            "encryptedData": ciphertext(),
            "tagIds": [],
        },
        headers=headers,
    ).json()

    created = client.post(
        f"/api/items/{item['id']}/attachments",
        json={
            "id": new_uuid(),
            "encryptedFilename": ciphertext(),
            "encryptedBlob": ciphertext(256),
            "sizeBytes": 256,
        },
        headers=headers,
    )
    assert created.status_code == 201

    fetched = client.get(f"/api/attachments/{created.json()['id']}")
    assert fetched.status_code == 200
    assert fetched.json()["sizeBytes"] == 256

    too_big = client.post(
        f"/api/items/{item['id']}/attachments",
        json={
            "id": new_uuid(),
            "encryptedFilename": ciphertext(),
            "encryptedBlob": ciphertext(64),
            "sizeBytes": settings.max_attachment_bytes + 1,
        },
        headers=headers,
    )
    assert too_big.status_code == 413
