"""Encrypted attachments.

Both the file name and the bytes arrive already encrypted under the vault key.
The server only enforces the size ceiling and ownership.
"""

from __future__ import annotations

from fastapi import APIRouter, status
from sqlalchemy import select

from app.core.deps import CurrentUser, DbDep, SettingsDep
from app.core.errors import AppError
from app.models import Attachment, Item, utcnow
from app.routers.items import load_item
from app.schemas.vault import AttachmentCreate, AttachmentResponse, AttachmentSummary

router = APIRouter(tags=["attachments"])


def _summary(row: Attachment) -> AttachmentSummary:
    return AttachmentSummary(
        id=row.id,
        item_id=row.item_id,
        encrypted_filename=row.encrypted_filename,
        size_bytes=row.size_bytes,
        created_at=row.created_at,
    )


@router.get("/items/{item_id}/attachments")
def list_attachments(
    item_id: str, user: CurrentUser, db: DbDep
) -> list[AttachmentSummary]:
    load_item(db, user.id, item_id)
    rows = db.execute(
        select(Attachment)
        .where(Attachment.item_id == item_id)
        .order_by(Attachment.created_at)
    ).scalars()
    return [_summary(row) for row in rows]


@router.post("/items/{item_id}/attachments", status_code=status.HTTP_201_CREATED)
def create_attachment(
    item_id: str,
    payload: AttachmentCreate,
    user: CurrentUser,
    db: DbDep,
    settings: SettingsDep,
) -> AttachmentSummary:
    load_item(db, user.id, item_id)

    if payload.size_bytes > settings.max_attachment_bytes:
        raise AppError(413, "payload_too_large", "The attachment is too large.")
    # The stored envelope is base64, so it is larger than the plaintext it
    # describes; both are bounded.
    if len(payload.encrypted_blob) > settings.max_attachment_bytes * 2:
        raise AppError(413, "payload_too_large", "The attachment is too large.")
    if db.get(Attachment, payload.id) is not None:
        raise AppError(409, "conflict", "The resource is in a conflicting state.")

    attachment = Attachment(
        id=payload.id,
        item_id=item_id,
        encrypted_filename=payload.encrypted_filename,
        encrypted_blob=payload.encrypted_blob,
        size_bytes=payload.size_bytes,
        created_at=utcnow(),
    )
    db.add(attachment)
    db.commit()
    return _summary(attachment)


@router.get("/attachments/{attachment_id}")
def get_attachment(
    attachment_id: str, user: CurrentUser, db: DbDep
) -> AttachmentResponse:
    row = db.execute(
        select(Attachment)
        .join(Item, Item.id == Attachment.item_id)
        .where(Attachment.id == attachment_id, Item.user_id == user.id)
    ).scalar_one_or_none()
    if row is None:
        raise AppError(404, "not_found", "The requested resource does not exist.")
    return AttachmentResponse(
        id=row.id,
        item_id=row.item_id,
        encrypted_filename=row.encrypted_filename,
        encrypted_blob=row.encrypted_blob,
        size_bytes=row.size_bytes,
        created_at=row.created_at,
    )


@router.delete("/attachments/{attachment_id}")
def delete_attachment(
    attachment_id: str, user: CurrentUser, db: DbDep
) -> dict[str, str]:
    row = db.execute(
        select(Attachment)
        .join(Item, Item.id == Attachment.item_id)
        .where(Attachment.id == attachment_id, Item.user_id == user.id)
    ).scalar_one_or_none()
    if row is None:
        raise AppError(404, "not_found", "The requested resource does not exist.")
    db.delete(row)
    db.commit()
    return {"status": "deleted"}
