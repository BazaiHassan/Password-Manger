"""Audit trail.

Records that an event happened and nothing about what it touched. There is no
item id, no title and no ciphertext in this table by design: an attacker who
reads the audit log learns activity timing, not content.
"""

from __future__ import annotations

from typing import Final

from fastapi import Request
from sqlalchemy.orm import Session as DbSession

from app.models import AuditLog, utcnow

REGISTER: Final = "auth.register"
LOGIN_SUCCESS: Final = "auth.login.success"
LOGIN_FAILURE: Final = "auth.login.failure"
LOGIN_RATE_LIMITED: Final = "auth.login.rate_limited"
LOGOUT: Final = "auth.logout"
TOKEN_REFRESH: Final = "auth.refresh"
TOKEN_REUSE_DETECTED: Final = "auth.refresh.reuse_detected"
PASSWORD_CHANGED: Final = "auth.password_changed"
ITEM_CREATED: Final = "vault.item.created"
ITEM_UPDATED: Final = "vault.item.updated"
ITEM_DELETED: Final = "vault.item.deleted"
ITEM_RESTORED: Final = "vault.item.restored"
ITEM_PURGED: Final = "vault.item.purged"
EXPORT: Final = "vault.export"
IMPORT: Final = "vault.import"


def client_ip(request: Request) -> str | None:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()[:45]
    return request.client.host[:45] if request.client else None


def user_agent(request: Request) -> str | None:
    value = request.headers.get("user-agent")
    return value[:256] if value else None


def record(
    db: DbSession, request: Request, action: str, user_id: str | None = None
) -> None:
    db.add(
        AuditLog(
            user_id=user_id,
            action=action,
            ip=client_ip(request),
            user_agent=user_agent(request),
            created_at=utcnow(),
        )
    )
