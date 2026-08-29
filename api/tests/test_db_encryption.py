"""Layer 2 checks: the file on disk must be unreadable without the key."""

from __future__ import annotations

import base64
import secrets
from pathlib import Path

import pytest
import sqlcipher3.dbapi2 as sqlcipher
from sqlalchemy import text

from app.db import build_engine


def test_database_file_is_not_a_plain_sqlite_file(tmp_path: Path) -> None:
    db_file = tmp_path / "vault.db"
    engine = build_engine(str(db_file))
    with engine.connect() as connection:
        connection.execute(text("CREATE TABLE probe (value TEXT)"))
        connection.execute(text("INSERT INTO probe VALUES ('canary-marker')"))
        connection.commit()
    engine.dispose()

    raw = db_file.read_bytes()
    assert not raw.startswith(b"SQLite format 3\x00")
    assert b"canary-marker" not in raw
    assert b"probe" not in raw


def test_wrong_key_cannot_open_the_database(tmp_path: Path) -> None:
    db_file = tmp_path / "vault.db"
    engine = build_engine(str(db_file))
    with engine.connect() as connection:
        connection.execute(text("CREATE TABLE probe (value TEXT)"))
        connection.commit()
    engine.dispose()

    wrong_key = base64.b64encode(secrets.token_bytes(32)).decode()
    connection = sqlcipher.connect(str(db_file))
    cursor = connection.cursor()
    cursor.execute(f"PRAGMA key = \"x'{base64.b64decode(wrong_key).hex()}'\"")
    with pytest.raises(sqlcipher.DatabaseError):
        cursor.execute("SELECT count(*) FROM sqlite_master")
    connection.close()
