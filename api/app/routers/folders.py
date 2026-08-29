"""Folder tree. Names are ciphertext; the shape of the tree is not."""

from __future__ import annotations

from fastapi import APIRouter, status
from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from app.core.deps import CurrentUser, DbDep
from app.core.errors import AppError
from app.models import Folder, utcnow
from app.schemas.vault import FolderCreate, FolderResponse, FolderUpdate

router = APIRouter(prefix="/folders", tags=["folders"])

MAX_DEPTH = 10


def _to_response(folder: Folder) -> FolderResponse:
    return FolderResponse(
        id=folder.id,
        encrypted_name=folder.encrypted_name,
        parent_id=folder.parent_id,
        position=folder.position,
        created_at=folder.created_at,
        updated_at=folder.updated_at,
    )


def _load(db: DbSession, user_id: str, folder_id: str) -> Folder:
    folder = db.execute(
        select(Folder).where(Folder.id == folder_id, Folder.user_id == user_id)
    ).scalar_one_or_none()
    if folder is None:
        raise AppError(404, "not_found", "The requested resource does not exist.")
    return folder


def _validate_parent(
    db: DbSession, user_id: str, folder_id: str, parent_id: str | None
) -> None:
    """Rejects a parent that would create a cycle or an over-deep tree."""
    if parent_id is None:
        return
    if parent_id == folder_id:
        raise AppError(400, "invalid_parent", "A folder cannot contain itself.")

    seen = {folder_id}
    current: str | None = parent_id
    depth = 0
    while current is not None:
        if current in seen:
            raise AppError(400, "invalid_parent", "A folder cannot contain itself.")
        seen.add(current)
        depth += 1
        if depth > MAX_DEPTH:
            raise AppError(400, "invalid_parent", "The folder tree is too deep.")
        parent = _load(db, user_id, current)
        current = parent.parent_id


@router.get("")
def list_folders(user: CurrentUser, db: DbDep) -> list[FolderResponse]:
    rows = db.execute(
        select(Folder)
        .where(Folder.user_id == user.id)
        .order_by(Folder.position, Folder.created_at)
    ).scalars()
    return [_to_response(folder) for folder in rows]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_folder(
    payload: FolderCreate, user: CurrentUser, db: DbDep
) -> FolderResponse:
    if db.get(Folder, payload.id) is not None:
        raise AppError(409, "conflict", "The resource is in a conflicting state.")
    _validate_parent(db, user.id, payload.id, payload.parent_id)

    folder = Folder(
        id=payload.id,
        user_id=user.id,
        parent_id=payload.parent_id,
        encrypted_name=payload.encrypted_name,
        position=payload.position,
    )
    db.add(folder)
    db.commit()
    return _to_response(folder)


@router.put("/{folder_id}")
def update_folder(
    folder_id: str, payload: FolderUpdate, user: CurrentUser, db: DbDep
) -> FolderResponse:
    folder = _load(db, user.id, folder_id)

    if "parent_id" in payload.model_fields_set:
        _validate_parent(db, user.id, folder_id, payload.parent_id)
        folder.parent_id = payload.parent_id
    if payload.encrypted_name is not None:
        folder.encrypted_name = payload.encrypted_name
    if payload.position is not None:
        folder.position = payload.position

    folder.updated_at = utcnow()
    db.commit()
    return _to_response(folder)


@router.delete("/{folder_id}")
def delete_folder(folder_id: str, user: CurrentUser, db: DbDep) -> dict[str, str]:
    """Removes the folder. Items inside it move to the root, they are kept."""
    folder = _load(db, user.id, folder_id)
    db.delete(folder)
    db.commit()
    return {"status": "deleted"}
