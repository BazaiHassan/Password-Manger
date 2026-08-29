from __future__ import annotations

import uuid

from tests.conftest import ciphertext, csrf_headers, register


def new_uuid() -> str:
    return str(uuid.uuid4())


def make_folder(client, **overrides) -> dict:
    payload = {
        "id": new_uuid(),
        "encryptedName": ciphertext(),
        "parentId": None,
        "position": 0,
    }
    payload.update(overrides)
    response = client.post("/api/folders", json=payload, headers=csrf_headers(client))
    assert response.status_code == 201, response.text
    return response.json()


def make_tag(client, **overrides) -> dict:
    payload = {"id": new_uuid(), "encryptedName": ciphertext(), "color": "blue"}
    payload.update(overrides)
    response = client.post("/api/tags", json=payload, headers=csrf_headers(client))
    assert response.status_code == 201, response.text
    return response.json()


def test_folders_nest(client) -> None:
    register(client, email="tree@example.com")
    parent = make_folder(client)
    child = make_folder(client, parentId=parent["id"])
    assert child["parentId"] == parent["id"]


def test_a_folder_cannot_become_its_own_parent(client) -> None:
    register(client, email="cycle@example.com")
    folder = make_folder(client)
    response = client.put(
        f"/api/folders/{folder['id']}",
        json={"parentId": folder["id"]},
        headers=csrf_headers(client),
    )
    assert response.status_code == 400


def test_a_folder_cycle_is_rejected(client) -> None:
    register(client, email="cycle2@example.com")
    parent = make_folder(client)
    child = make_folder(client, parentId=parent["id"])

    response = client.put(
        f"/api/folders/{parent['id']}",
        json={"parentId": child["id"]},
        headers=csrf_headers(client),
    )
    assert response.status_code == 400


def test_folder_names_must_be_ciphertext(client) -> None:
    register(client, email="fname@example.com")
    response = client.post(
        "/api/folders",
        json={"id": new_uuid(), "encryptedName": "Work", "parentId": None, "position": 0},
        headers=csrf_headers(client),
    )
    assert response.status_code == 422


def test_deleting_a_folder_keeps_its_items(client) -> None:
    register(client, email="keep@example.com")
    folder = make_folder(client)
    item = client.post(
        "/api/items",
        json={
            "id": new_uuid(),
            "type": "login",
            "folderId": folder["id"],
            "encryptedData": ciphertext(),
            "tagIds": [],
        },
        headers=csrf_headers(client),
    ).json()

    client.delete(f"/api/folders/{folder['id']}", headers=csrf_headers(client))

    survivor = client.get(f"/api/items/{item['id']}")
    assert survivor.status_code == 200
    assert survivor.json()["folderId"] is None


def test_tag_colour_is_restricted_to_the_palette(client) -> None:
    register(client, email="colour@example.com")
    response = client.post(
        "/api/tags",
        json={"id": new_uuid(), "encryptedName": ciphertext(), "color": "chartreuse"},
        headers=csrf_headers(client),
    )
    assert response.status_code == 422


def test_items_can_be_tagged(client) -> None:
    register(client, email="tagged@example.com")
    tag = make_tag(client)
    created = client.post(
        "/api/items",
        json={
            "id": new_uuid(),
            "type": "login",
            "folderId": None,
            "encryptedData": ciphertext(),
            "tagIds": [tag["id"]],
        },
        headers=csrf_headers(client),
    )
    assert created.status_code == 201
    assert created.json()["tagIds"] == [tag["id"]]


def test_tagging_with_someone_elses_tag_is_refused(client) -> None:
    register(client, email="tagowner@example.com")
    tag = make_tag(client)
    client.post("/api/auth/logout")

    register(client, email="tagthief@example.com")
    response = client.post(
        "/api/items",
        json={
            "id": new_uuid(),
            "type": "login",
            "folderId": None,
            "encryptedData": ciphertext(),
            "tagIds": [tag["id"]],
        },
        headers=csrf_headers(client),
    )
    assert response.status_code == 404
