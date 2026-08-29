from __future__ import annotations

from sqlalchemy import Boolean, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, Timestamps, UUIDPrimaryKey


class User(Base, UUIDPrimaryKey, Timestamps):
    """An account.

    ``auth_hash`` is *not* the master password and not even the value the
    browser derives from it. The browser sends ``authHash`` (an HKDF output of
    the Argon2id master key); this column holds a second Argon2id hash of that
    value, so a stolen database yields nothing directly replayable.

    ``protected_key`` is the vault key sealed under a key derived from the
    master password. The server hands it back at login and cannot open it.
    """

    __tablename__ = "users"

    email: Mapped[str] = mapped_column(String(320), unique=True, nullable=False)
    auth_hash: Mapped[str] = mapped_column(Text, nullable=False)
    kdf_salt: Mapped[str] = mapped_column(String(64), nullable=False)
    kdf_params_json: Mapped[str] = mapped_column(Text, nullable=False)
    protected_key: Mapped[str] = mapped_column(Text, nullable=False)
    settings_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    sessions = relationship(
        "Session", back_populates="user", cascade="all, delete-orphan"
    )
    items = relationship("Item", back_populates="user", cascade="all, delete-orphan")
    folders = relationship(
        "Folder", back_populates="user", cascade="all, delete-orphan"
    )
    tags = relationship("Tag", back_populates="user", cascade="all, delete-orphan")
