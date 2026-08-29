"""Vault item CRUD.

Every row is scoped to the authenticated user, and an id belonging to someone
else returns 404 rather than 403 — a 403 would confirm the id exists.
"""

from __future__ import annotations

from datetime import datetime, timedelta

from fastapi import APIRouter, Query, Request, status
from sqlalchemy import delete, select
from sqlalchemy.orm import Session as DbSession

from app.core import audit
from app.core.deps import CurrentUser, DbDep
from app.core.errors import AppError
from app.models import Item, ItemHistory, ItemTag, Tag, new_id, utcnow
from app.schemas.vault import (
    HistoryEntry,
    ItemCreate,
    ItemListResponse,
    ItemResponse,
    ItemUpdate,
)

router = APIRouter(prefix="/items", tags=["items"])

MAX_HISTORY_VERSIONS = 20
TRASH_RETENTION_DAYS = 30


def tag_ids_for(db: DbSession, item_id: str) -> list[str]:
    return list(
        db.execute(select(ItemTag.tag_id).where(ItemTag.item_id == item_id)).scalars()
    )


def to_response(db: DbSession, item: Item) -> ItemResponse:
    return ItemResponse(
        id=item.id,
        type=item.type,
        folder_id=item.folder_id,
        encrypted_data=item.encrypted_data,
        tag_ids=tag_ids_for(db, item.id),
        created_at=item.created_at,
        updated_at=item.updated_at,
        deleted_at=item.deleted_at,
    )


def load_item(db: DbSession, user_id: str, item_id: str) -> Item:
    item = db.execute(
        select(Item).where(Item.id == item_id, Item.user_id == user_id)
    ).scalar_one_or_none()
    if item is None:
        raise AppError(404, "not_found", "The requested resource does not exist.")
    return item


def purge_expired_trash(db: DbSession, user_id: str) -> None:
    """Deletes items that have been in the trash beyond the retention window."""
    cutoff = utcnow() - timedelta(days=TRASH_RETENTION_DAYS)
    expired = list(
        db.execute(
            select(Item.id).where(
                Item.user_id == user_id,
                Item.deleted_at.is_not(None),
                Item.deleted_at < cutoff,
            )
        ).scalars()
    )
    if expired:
        db.execute(delete(Item).where(Item.id.in_(expired)))


def _replace_tags(db: DbSession, user_id: str, item_id: str, tag_ids: list[str]) -> None:
    owned = set(
        db.execute(select(Tag.id).where(Tag.user_id == user_id)).scalars()
    )
    unknown = [tag_id for tag_id in tag_ids if tag_id not in owned]
    if unknown:
        raise AppError(404, "not_found", "The requested resource does not exist.")

    db.execute(delete(ItemTag).where(ItemTag.item_id == item_id))
    for tag_id in dict.fromkeys(tag_ids):
        db.add(ItemTag(item_id=item_id, tag_id=tag_id))


def _push_history(db: DbSession, item: Item) -> None:
    db.add(
        ItemHistory(
            id=new_id(),
            item_id=item.id,
            encrypted_data=item.encrypted_data,
            created_at=utcnow(),
        )
    )
    # Flush first: the row just added has to be visible to the query that
    # decides which versions to keep, or the cap ends up one too high.
    db.flush()
    keep = list(
        db.execute(
            select(ItemHistory.id)
            .where(ItemHistory.item_id == item.id)
            .order_by(ItemHistory.created_at.desc())
            .limit(MAX_HISTORY_VERSIONS)
        ).scalars()
    )
    db.execute(
        delete(ItemHistory).where(
            ItemHistory.item_id == item.id, ItemHistory.id.not_in(keep)
        )
    )


@router.get("")
def list_items(
    user: CurrentUser,
    db: DbDep,
    since: datetime | None = Query(
        default=None,
        description="Return only rows changed at or after this UTC timestamp.",
    ),
    include_deleted: bool = Query(default=True, alias="includeDeleted"),
) -> ItemListResponse:
    purge_expired_trash(db, user.id)
    db.commit()

    query = select(Item).where(Item.user_id == user.id)
    if since is not None:
        cutoff = since.replace(tzinfo=None) if since.tzinfo else since
        query = query.where(Item.updated_at >= cutoff)
    if not include_deleted:
        query = query.where(Item.deleted_at.is_(None))

    items = list(db.execute(query.order_by(Item.updated_at.desc())).scalars())
    return ItemListResponse(
        items=[to_response(db, item) for item in items], server_time=utcnow()
    )


@router.post("", status_code=status.HTTP_201_CREATED)
def create_item(
    payload: ItemCreate, request: Request, user: CurrentUser, db: DbDep
) -> ItemResponse:
    if db.get(Item, payload.id) is not None:
        raise AppError(409, "conflict", "The resource is in a conflicting state.")

    item = Item(
        id=payload.id,
        user_id=user.id,
        folder_id=payload.folder_id,
        type=payload.type,
        encrypted_data=payload.encrypted_data,
    )
    db.add(item)
    db.flush()
    if payload.tag_ids:
        _replace_tags(db, user.id, item.id, payload.tag_ids)
    audit.record(db, request, audit.ITEM_CREATED, user.id)
    db.commit()
    return to_response(db, item)


@router.get("/{item_id}")
def get_item(item_id: str, user: CurrentUser, db: DbDep) -> ItemResponse:
    return to_response(db, load_item(db, user.id, item_id))


@router.put("/{item_id}")
def update_item(
    item_id: str,
    payload: ItemUpdate,
    request: Request,
    user: CurrentUser,
    db: DbDep,
) -> ItemResponse:
    item = load_item(db, user.id, item_id)

    if payload.encrypted_data is not None and payload.encrypted_data != item.encrypted_data:
        _push_history(db, item)
        item.encrypted_data = payload.encrypted_data
    if payload.type is not None:
        item.type = payload.type
    if "folder_id" in payload.model_fields_set:
        item.folder_id = payload.folder_id
    if payload.tag_ids is not None:
        _replace_tags(db, user.id, item.id, payload.tag_ids)

    item.updated_at = utcnow()
    audit.record(db, request, audit.ITEM_UPDATED, user.id)
    db.commit()
    return to_response(db, item)


@router.delete("/{item_id}")
def delete_item(
    item_id: str, request: Request, user: CurrentUser, db: DbDep
) -> dict[str, str]:
    """Soft delete. The row stays recoverable for 30 days."""
    item = load_item(db, user.id, item_id)
    if item.deleted_at is None:
        item.deleted_at = utcnow()
        item.updated_at = item.deleted_at
    audit.record(db, request, audit.ITEM_DELETED, user.id)
    db.commit()
    return {"status": "deleted"}


@router.post("/{item_id}/restore")
def restore_item(
    item_id: str, request: Request, user: CurrentUser, db: DbDep
) -> ItemResponse:
    item = load_item(db, user.id, item_id)
    item.deleted_at = None
    item.updated_at = utcnow()
    audit.record(db, request, audit.ITEM_RESTORED, user.id)
    db.commit()
    return to_response(db, item)


@router.delete("/{item_id}/purge")
def purge_item(
    item_id: str, request: Request, user: CurrentUser, db: DbDep
) -> dict[str, str]:
    """Irreversible delete of an item and everything attached to it."""
    item = load_item(db, user.id, item_id)
    db.delete(item)
    audit.record(db, request, audit.ITEM_PURGED, user.id)
    db.commit()
    return {"status": "purged"}


@router.get("/{item_id}/history")
def item_history(item_id: str, user: CurrentUser, db: DbDep) -> list[HistoryEntry]:
    load_item(db, user.id, item_id)
    rows = db.execute(
        select(ItemHistory)
        .where(ItemHistory.item_id == item_id)
        .order_by(ItemHistory.created_at.desc())
    ).scalars()
    return [
        HistoryEntry(
            id=row.id, encrypted_data=row.encrypted_data, created_at=row.created_at
        )
        for row in rows
    ]
