"""Tags. The name is ciphertext; the colour is one of eight fixed swatches."""

from __future__ import annotations

from fastapi import APIRouter, status
from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from app.core.deps import CurrentUser, DbDep
from app.core.errors import AppError
from app.models import Tag, utcnow
from app.schemas.vault import TagCreate, TagResponse, TagUpdate

router = APIRouter(prefix="/tags", tags=["tags"])


def _to_response(tag: Tag) -> TagResponse:
    return TagResponse(
        id=tag.id,
        encrypted_name=tag.encrypted_name,
        color=tag.color,
        created_at=tag.created_at,
        updated_at=tag.updated_at,
    )


def _load(db: DbSession, user_id: str, tag_id: str) -> Tag:
    tag = db.execute(
        select(Tag).where(Tag.id == tag_id, Tag.user_id == user_id)
    ).scalar_one_or_none()
    if tag is None:
        raise AppError(404, "not_found", "The requested resource does not exist.")
    return tag


@router.get("")
def list_tags(user: CurrentUser, db: DbDep) -> list[TagResponse]:
    rows = db.execute(
        select(Tag).where(Tag.user_id == user.id).order_by(Tag.created_at)
    ).scalars()
    return [_to_response(tag) for tag in rows]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_tag(payload: TagCreate, user: CurrentUser, db: DbDep) -> TagResponse:
    if db.get(Tag, payload.id) is not None:
        raise AppError(409, "conflict", "The resource is in a conflicting state.")
    tag = Tag(
        id=payload.id,
        user_id=user.id,
        encrypted_name=payload.encrypted_name,
        color=payload.color,
    )
    db.add(tag)
    db.commit()
    return _to_response(tag)


@router.put("/{tag_id}")
def update_tag(
    tag_id: str, payload: TagUpdate, user: CurrentUser, db: DbDep
) -> TagResponse:
    tag = _load(db, user.id, tag_id)
    if payload.encrypted_name is not None:
        tag.encrypted_name = payload.encrypted_name
    if payload.color is not None:
        tag.color = payload.color
    tag.updated_at = utcnow()
    db.commit()
    return _to_response(tag)


@router.delete("/{tag_id}")
def delete_tag(tag_id: str, user: CurrentUser, db: DbDep) -> dict[str, str]:
    tag = _load(db, user.id, tag_id)
    db.delete(tag)
    db.commit()
    return {"status": "deleted"}
