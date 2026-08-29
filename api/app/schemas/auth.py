from __future__ import annotations

from app.schemas.common import (
    ApiModel,
    Base64Key,
    Base64Salt,
    Ciphertext,
    Email,
    KdfParams,
)


class RegisterRequest(ApiModel):
    email: Email
    auth_hash: Base64Key
    kdf_salt: Base64Salt
    kdf_params: KdfParams
    protected_key: Ciphertext


class PreloginRequest(ApiModel):
    email: Email


class PreloginResponse(ApiModel):
    kdf_salt: str
    kdf_params: KdfParams


class LoginRequest(ApiModel):
    email: Email
    auth_hash: Base64Key


class SessionResponse(ApiModel):
    email: str
    protected_key: str
    kdf_salt: str
    kdf_params: KdfParams
    # So the browser can reject an oversized file before spending time
    # encrypting it, rather than learning about the limit from a 413.
    max_attachment_bytes: int


class ChangePasswordRequest(ApiModel):
    current_auth_hash: Base64Key
    new_auth_hash: Base64Key
    new_kdf_salt: Base64Salt
    new_kdf_params: KdfParams
    new_protected_key: Ciphertext
    # Nothing else is re-encrypted: the vault key never changes, only the
    # envelope around it does. That is the whole point of the indirection.
