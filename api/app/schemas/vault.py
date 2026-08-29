from __future__ import annotations

from typing import Annotated, Literal

from pydantic import Field, StringConstraints

from app.models.vault import ITEM_TYPES, TAG_COLORS
from app.schemas.common import ApiModel, Ciphertext, UtcDatetime, Uuid

ItemType = Literal[ITEM_TYPES]  # type: ignore[valid-type]
TagColor = Literal[TAG_COLORS]  # type: ignore[valid-type]

Filename = Annotated[str, StringConstraints(max_length=400)]


class ItemCreate(ApiModel):
    # The id comes from the client because it is the AES-GCM associated data
    # for the item's own ciphertext: it has to exist before encryption.
    id: Uuid
    type: ItemType
    folder_id: Uuid | None = None
    encrypted_data: Ciphertext
    tag_ids: list[Uuid] = Field(default_factory=list, max_length=64)


class ItemUpdate(ApiModel):
    type: ItemType | None = None
    folder_id: Uuid | None = None
    encrypted_data: Ciphertext | None = None
    tag_ids: list[Uuid] | None = Field(default=None, max_length=64)


class ItemResponse(ApiModel):
    id: str
    type: str
    folder_id: str | None
    encrypted_data: str
    tag_ids: list[str]
    created_at: UtcDatetime
    updated_at: UtcDatetime
    deleted_at: UtcDatetime | None


class ItemListResponse(ApiModel):
    items: list[ItemResponse]
    server_time: UtcDatetime


class HistoryEntry(ApiModel):
    id: str
    encrypted_data: str
    created_at: UtcDatetime


class FolderCreate(ApiModel):
    id: Uuid
    encrypted_name: Ciphertext
    parent_id: Uuid | None = None
    position: int = Field(default=0, ge=0, le=100000)


class FolderUpdate(ApiModel):
    encrypted_name: Ciphertext | None = None
    parent_id: Uuid | None = None
    position: int | None = Field(default=None, ge=0, le=100000)


class FolderResponse(ApiModel):
    id: str
    encrypted_name: str
    parent_id: str | None
    position: int
    created_at: UtcDatetime
    updated_at: UtcDatetime


class TagCreate(ApiModel):
    id: Uuid
    encrypted_name: Ciphertext
    color: TagColor = "gray"


class TagUpdate(ApiModel):
    encrypted_name: Ciphertext | None = None
    color: TagColor | None = None


class TagResponse(ApiModel):
    id: str
    encrypted_name: str
    color: str
    created_at: UtcDatetime
    updated_at: UtcDatetime


class AttachmentCreate(ApiModel):
    id: Uuid
    encrypted_filename: Ciphertext
    encrypted_blob: Ciphertext
    size_bytes: int = Field(ge=1)


class AttachmentSummary(ApiModel):
    id: str
    item_id: str
    encrypted_filename: str
    size_bytes: int
    created_at: UtcDatetime


class AttachmentResponse(AttachmentSummary):
    encrypted_blob: str


class ExportBundle(ApiModel):
    """Every ciphertext the account owns, exactly as stored.

    The server assembles this without being able to read any of it. Restoring
    it needs the same master password.
    """

    format: Literal["passwordmanager-export"] = "passwordmanager-export"
    version: Literal[1] = 1
    exported_at: UtcDatetime
    kdf_salt: str
    kdf_params: dict
    protected_key: str
    folders: list[FolderResponse]
    tags: list[TagResponse]
    items: list[ItemResponse]
    attachments: list[AttachmentResponse]


class ImportBundle(ApiModel):
    folders: list[FolderCreate] = Field(default_factory=list, max_length=5000)
    tags: list[TagCreate] = Field(default_factory=list, max_length=5000)
    items: list[ItemCreate] = Field(default_factory=list, max_length=50000)


class ImportResult(ApiModel):
    folders_created: int
    tags_created: int
    items_created: int
    skipped: int
