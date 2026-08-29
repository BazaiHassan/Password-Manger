from __future__ import annotations

from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, UUIDPrimaryKey


class AuditLog(Base, UUIDPrimaryKey):
    """Security-relevant events only.

    Records that something happened, never what it contained: no item id, no
    title, no ciphertext. Actions are a fixed vocabulary defined in
    ``app.core.audit``.
    """

    __tablename__ = "audit_log"

    user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True
    )
    action: Mapped[str] = mapped_column(String(48), nullable=False)
    ip: Mapped[str | None] = mapped_column(String(45), nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String(256), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(), nullable=False
    )


class LoginAttempt(Base, UUIDPrimaryKey):
    """Persistent half of the login rate limiter.

    ``subject`` is either ``ip:<address>`` or ``account:<sha256 of e-mail>``.
    The e-mail is hashed so the throttling table cannot be mined for the list
    of registered addresses.
    """

    __tablename__ = "login_attempts"
    __table_args__ = (Index("ix_login_attempts_subject_time", "subject", "created_at"),)

    subject: Mapped[str] = mapped_column(String(80), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(), nullable=False
    )
