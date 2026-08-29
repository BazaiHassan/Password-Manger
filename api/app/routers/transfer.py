"""Backup export and import.

The export is the account's ciphertext verbatim, plus the KDF parameters and
the sealed vault key needed to open it again. The server assembles it without
being able to read a single field.
"""

from __future__ import annotations

import json

from fastapi import APIRouter, Request
from sqlalchemy import select

from app.core import audit
from app.core.deps import CurrentUser, DbDep
from app.models import Attachment, Folder, Item, ItemTag, Tag, utcnow
from app.routers.folders import _to_response as folder_response
from app.routers.items import to_response as item_response
from app.routers.tags import _to_response as tag_response
from app.schemas.vault import (
    AttachmentResponse,
    ExportBundle,
    ImportBundle,
    ImportResult,
)

router = APIRouter(tags=["transfer"])


@router.get("/export")
def export_vault(request: Request, user: CurrentUser, db: DbDep) -> ExportBundle:
    folders = list(
        db.execute(select(Folder).where(Folder.user_id == user.id)).scalars()
    )
    tags = list(db.execute(select(Tag).where(Tag.user_id == user.id)).scalars())
    items = list(db.execute(select(Item).where(Item.user_id == user.id)).scalars())
    attachments = list(
        db.execute(
            select(Attachment)
            .join(Item, Item.id == Attachment.item_id)
            .where(Item.user_id == user.id)
        ).scalars()
    )

    bundle = ExportBundle(
        exported_at=utcnow(),
        kdf_salt=user.kdf_salt,
        kdf_params=json.loads(user.kdf_params_json),
        protected_key=user.protected_key,
        folders=[folder_response(folder) for folder in folders],
        tags=[tag_response(tag) for tag in tags],
        items=[item_response(db, item) for item in items],
        attachments=[
            AttachmentResponse(
                id=row.id,
                item_id=row.item_id,
                encrypted_filename=row.encrypted_filename,
                encrypted_blob=row.encrypted_blob,
                size_bytes=row.size_bytes,
                created_at=row.created_at,
            )
            for row in attachments
        ],
    )
    audit.record(db, request, audit.EXPORT, user.id)
    db.commit()
    return bundle


@router.post("/import")
def import_vault(
    payload: ImportBundle, request: Request, user: CurrentUser, db: DbDep
) -> ImportResult:
    """Adds rows that do not exist yet. Existing ids are skipped, never
    overwritten, so a re-run of the same import is harmless."""
    skipped = 0

    existing_folders = set(
        db.execute(select(Folder.id).where(Folder.user_id == user.id)).scalars()
    )
    folders_created = 0
    for folder in payload.folders:
        if folder.id in existing_folders or db.get(Folder, folder.id) is not None:
            skipped += 1
            continue
        db.add(
            Folder(
                id=folder.id,
                user_id=user.id,
                parent_id=folder.parent_id,
                encrypted_name=folder.encrypted_name,
                position=folder.position,
            )
        )
        folders_created += 1

    tags_created = 0
    for tag in payload.tags:
        if db.get(Tag, tag.id) is not None:
            skipped += 1
            continue
        db.add(
            Tag(
                id=tag.id,
                user_id=user.id,
                encrypted_name=tag.encrypted_name,
                color=tag.color,
            )
        )
        tags_created += 1

    db.flush()

    items_created = 0
    for item in payload.items:
        if db.get(Item, item.id) is not None:
            skipped += 1
            continue
        db.add(
            Item(
                id=item.id,
                user_id=user.id,
                folder_id=item.folder_id,
                type=item.type,
                encrypted_data=item.encrypted_data,
            )
        )
        db.flush()
        for tag_id in dict.fromkeys(item.tag_ids):
            if db.get(Tag, tag_id) is not None:
                db.add(ItemTag(item_id=item.id, tag_id=tag_id))
        items_created += 1

    audit.record(db, request, audit.IMPORT, user.id)
    db.commit()
    return ImportResult(
        folders_created=folders_created,
        tags_created=tags_created,
        items_created=items_created,
        skipped=skipped,
    )
