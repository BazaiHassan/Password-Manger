"""Database engine wired to SQLCipher.

Layer 2 of the security model: the whole SQLite file is encrypted on disk with
AES-256. The key is passed as a raw 32-byte value (``PRAGMA key = "x'...'"``)
so SQLCipher uses it directly instead of running its own KDF over a passphrase.

The key never appears in a log line: SQLAlchemy echo stays off, and the pragma
is issued through the DBAPI cursor rather than through the ORM.
"""

from __future__ import annotations

import os
from collections.abc import Iterator
from pathlib import Path

import sqlcipher3.dbapi2 as sqlcipher
from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from app.config import get_settings

_engine: Engine | None = None
_SessionFactory: sessionmaker[Session] | None = None


def _apply_pragmas(dbapi_connection, _connection_record) -> None:
    settings = get_settings()
    key_hex = settings.db_encryption_key_bytes.hex()
    cursor = dbapi_connection.cursor()
    try:
        # Must be the very first statement on the connection.
        cursor.execute(f"PRAGMA key = \"x'{key_hex}'\"")
        cursor.execute("PRAGMA foreign_keys = ON")
        cursor.execute("PRAGMA journal_mode = WAL")
        cursor.execute("PRAGMA synchronous = NORMAL")
        cursor.execute("PRAGMA busy_timeout = 5000")
        # Forces SQLCipher to actually decrypt a page now, so a wrong key
        # fails loudly at connect time instead of at first query.
        cursor.execute("SELECT count(*) FROM sqlite_master")
    finally:
        cursor.close()
        del key_hex


def build_engine(db_path: str | None = None) -> Engine:
    """Creates an engine for ``db_path`` (defaults to the configured path)."""
    settings = get_settings()
    path = Path(db_path or settings.db_path)
    parent = str(path.parent)
    if parent not in ("", "."):
        os.makedirs(parent, exist_ok=True)

    engine = create_engine(
        f"sqlite:///{path}",
        module=sqlcipher,
        echo=False,
        future=True,
        connect_args={"check_same_thread": False},
    )
    event.listen(engine, "connect", _apply_pragmas)
    return engine


def get_engine() -> Engine:
    global _engine
    if _engine is None:
        _engine = build_engine()
    return _engine


def get_session_factory() -> sessionmaker[Session]:
    global _SessionFactory
    if _SessionFactory is None:
        _SessionFactory = sessionmaker(
            bind=get_engine(), autoflush=False, expire_on_commit=False
        )
    return _SessionFactory


def get_db() -> Iterator[Session]:
    """FastAPI dependency yielding a session that is always closed."""
    session = get_session_factory()()
    try:
        yield session
    finally:
        session.close()


def database_is_reachable() -> bool:
    """True when the file opens and decrypts with the configured key."""
    try:
        with get_engine().connect() as connection:
            connection.execute(text("SELECT 1"))
        return True
    except Exception:  # noqa: BLE001 - details must not reach the client
        return False


def dispose_engine() -> None:
    global _engine, _SessionFactory
    if _engine is not None:
        _engine.dispose()
    _engine = None
    _SessionFactory = None
