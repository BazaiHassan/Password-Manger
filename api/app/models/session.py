from __future__ import annotations

from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, Timestamps, UUIDPrimaryKey


class Session(Base, UUIDPrimaryKey, Timestamps):
    """A refresh-token family.

    Only the SHA-256 of the refresh token is stored, so a database leak does
    not hand out live sessions. ``rotated_from_id`` lets the server detect a
    replayed token and revoke the whole family.
    """

    __tablename__ = "sessions"

    user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    refresh_token_hash: Mapped[str] = mapped_column(
        String(64), unique=True, nullable=False, index=True
    )
    family_id: Mapped[str] = mapped_column(String(36), nullable=False, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(
        DateTime(), nullable=True
    )

    user = relationship("User", back_populates="sessions")
