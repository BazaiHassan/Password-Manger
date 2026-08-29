"""Vault content tables.

Everything the user typed lives in an ``encrypted_*`` column holding a
``v1.<iv>.<ciphertext+tag>`` string produced in the browser. The server never
holds a key that can open any of them.

Columns kept in the clear, and why:

* ``id`` / ``user_id`` / ``item_id`` — needed to address and scope a row, and
  the item id doubles as the AES-GCM associated data, so it must be visible.
* ``type`` — the API and the trash view need to group by kind without
  decrypting; the client also uses it to pick a form.
* ``folder_id`` / ``parent_id`` / ``item_tags`` — the tree and the tag graph
  are structure, not content. Names are encrypted.
* ``created_at`` / ``updated_at`` / ``deleted_at`` — required for incremental
  sync (``?since=``) and for the 30-day trash sweep.
* ``color`` — a fixed enum of eight swatch names, not user text.
* ``size_bytes`` — enforced server-side against the attachment size limit.

Everything else, including the title, the favourite flag, usage counters and
custom fields, lives inside the encrypted blob.
"""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, Timestamps, UUIDPrimaryKey

ITEM_TYPES = (
    "login",
    "card",
    "note",
    "identity",
    "api_key",
    "ssh_key",
    "wifi",
    "document",
    "crypto_wallet",
)

TAG_COLORS = (
    "blue",
    "purple",
    "pink",
    "red",
    "orange",
    "yellow",
    "green",
    "gray",
)


class Folder(Base, UUIDPrimaryKey, Timestamps):
    __tablename__ = "folders"

    user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    parent_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("folders.id", ondelete="CASCADE"), nullable=True
    )
    encrypted_name: Mapped[str] = mapped_column(Text, nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    user = relationship("User", back_populates="folders")


class Tag(Base, UUIDPrimaryKey, Timestamps):
    __tablename__ = "tags"
    __table_args__ = (
        CheckConstraint(
            "color IN ('" + "','".join(TAG_COLORS) + "')", name="ck_tags_color"
        ),
    )

    user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    encrypted_name: Mapped[str] = mapped_column(Text, nullable=False)
    color: Mapped[str] = mapped_column(String(16), nullable=False, default="gray")

    user = relationship("User", back_populates="tags")


class Item(Base, UUIDPrimaryKey, Timestamps):
    __tablename__ = "items"
    __table_args__ = (
        CheckConstraint(
            "type IN ('" + "','".join(ITEM_TYPES) + "')", name="ck_items_type"
        ),
        Index("ix_items_user_updated", "user_id", "updated_at"),
    )

    user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    folder_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("folders.id", ondelete="SET NULL"), nullable=True
    )
    type: Mapped[str] = mapped_column(String(20), nullable=False)
    encrypted_data: Mapped[str] = mapped_column(Text, nullable=False)
    deleted_at: Mapped[datetime | None] = mapped_column(
        DateTime(), nullable=True
    )

    user = relationship("User", back_populates="items")
    history = relationship(
        "ItemHistory", back_populates="item", cascade="all, delete-orphan"
    )
    attachments = relationship(
        "Attachment", back_populates="item", cascade="all, delete-orphan"
    )
    tags = relationship("ItemTag", cascade="all, delete-orphan")


class ItemTag(Base):
    __tablename__ = "item_tags"

    item_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("items.id", ondelete="CASCADE"), primary_key=True
    )
    tag_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("tags.id", ondelete="CASCADE"), primary_key=True
    )


class ItemHistory(Base, UUIDPrimaryKey):
    """Previous encrypted versions of an item. Capped at 20 rows per item."""

    __tablename__ = "item_history"

    item_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("items.id", ondelete="CASCADE"), nullable=False, index=True
    )
    encrypted_data: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(), nullable=False
    )

    item = relationship("Item", back_populates="history")


class Attachment(Base, UUIDPrimaryKey):
    __tablename__ = "attachments"

    item_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("items.id", ondelete="CASCADE"), nullable=False, index=True
    )
    encrypted_filename: Mapped[str] = mapped_column(Text, nullable=False)
    encrypted_blob: Mapped[str] = mapped_column(Text, nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(), nullable=False
    )

    item = relationship("Item", back_populates="attachments")
