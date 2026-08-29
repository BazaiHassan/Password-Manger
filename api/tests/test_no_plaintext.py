"""Proof that neither layer leaks readable content.

The suite encrypts a marker exactly the way the browser does — AES-256-GCM
with the item id as associated data — stores it through the API, then reads
the database file straight off the disk.
"""

from __future__ import annotations

import base64
import os
import secrets
import uuid

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from app.db import get_engine
from tests.conftest import DB_FILE, csrf_headers, register

MARKER = "correct-horse-battery-staple-9f3a"


def encrypt(plaintext: str, item_id: str, key: bytes) -> str:
    iv = secrets.token_bytes(12)
    sealed = AESGCM(key).encrypt(iv, plaintext.encode("utf-8"), item_id.encode("ascii"))
    return f"v1.{base64.b64encode(iv).decode()}.{base64.b64encode(sealed).decode()}"


def _database_bytes() -> bytes:
    # WAL pages count too: a value could otherwise sit unencrypted in a
    # sidecar file rather than in the main database.
    get_engine().dispose()
    data = b""
    for suffix in ("", "-wal", "-shm"):
        path = DB_FILE + suffix
        if os.path.exists(path):
            with open(path, "rb") as handle:
                data += handle.read()
    return data


def test_stored_item_leaves_no_readable_trace_on_disk(client) -> None:
    register(client, email="disk@example.com")

    key = secrets.token_bytes(32)
    item_id = str(uuid.uuid4())
    envelope = encrypt(f'{{"title":"{MARKER}","password":"{MARKER}"}}', item_id, key)

    created = client.post(
        "/api/items",
        json={
            "id": item_id,
            "type": "login",
            "folderId": None,
            "encryptedData": envelope,
            "tagIds": [],
        },
        headers=csrf_headers(client),
    )
    assert created.status_code == 201

    raw = _database_bytes()
    assert MARKER.encode() not in raw
    # Layer 2: even the ciphertext envelope is unreadable in the file.
    assert envelope.encode() not in raw
    assert b"SQLite format 3\x00" != raw[:16]


def test_response_payloads_carry_ciphertext_only(client) -> None:
    register(client, email="wire@example.com")

    key = secrets.token_bytes(32)
    item_id = str(uuid.uuid4())
    envelope = encrypt(f'{{"password":"{MARKER}"}}', item_id, key)

    client.post(
        "/api/items",
        json={
            "id": item_id,
            "type": "login",
            "folderId": None,
            "encryptedData": envelope,
            "tagIds": [],
        },
        headers=csrf_headers(client),
    )

    listing = client.get("/api/items")
    assert MARKER not in listing.text
    assert envelope in listing.text

    exported = client.get("/api/export")
    assert MARKER not in exported.text


def test_ciphertext_decrypts_back_to_the_original(client) -> None:
    """Round trip through the API leaves the envelope byte-identical."""
    register(client, email="round@example.com")

    key = secrets.token_bytes(32)
    item_id = str(uuid.uuid4())
    plaintext = f'{{"password":"{MARKER}"}}'
    envelope = encrypt(plaintext, item_id, key)

    client.post(
        "/api/items",
        json={
            "id": item_id,
            "type": "login",
            "folderId": None,
            "encryptedData": envelope,
            "tagIds": [],
        },
        headers=csrf_headers(client),
    )

    stored = client.get(f"/api/items/{item_id}").json()["encryptedData"]
    version, iv_b64, body_b64 = stored.split(".")
    assert version == "v1"

    recovered = AESGCM(key).decrypt(
        base64.b64decode(iv_b64), base64.b64decode(body_b64), item_id.encode("ascii")
    )
    assert recovered.decode() == plaintext


def test_associated_data_binds_ciphertext_to_its_item_id(client) -> None:
    """A blob moved onto another item's id must fail to decrypt."""
    key = secrets.token_bytes(32)
    item_id = str(uuid.uuid4())
    other_id = str(uuid.uuid4())
    envelope = encrypt('{"password":"x"}', item_id, key)

    _, iv_b64, body_b64 = envelope.split(".")
    try:
        AESGCM(key).decrypt(
            base64.b64decode(iv_b64),
            base64.b64decode(body_b64),
            other_id.encode("ascii"),
        )
    except Exception:
        return
    raise AssertionError("ciphertext decrypted under the wrong associated data")
