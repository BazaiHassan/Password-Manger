"""Shared request/response types.

The ciphertext types below let the API reject anything that is not in the
versioned envelope the client produces. The server cannot read the payload,
but it can and does refuse to store something that was never encrypted.
"""

from __future__ import annotations

import re
from datetime import UTC, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, PlainSerializer, StringConstraints
from pydantic.alias_generators import to_camel


def _as_utc_iso(value: datetime) -> str:
    """Serialises a stored naive timestamp as explicit UTC.

    Everything in the database is UTC, but SQLite keeps no offset. Emitting a
    bare "2026-08-28T23:10:00" makes `new Date(...)` in the browser read it as
    local time, which silently shifts every relative timestamp by the user's
    offset. The trailing Z removes the ambiguity.
    """
    aware = value if value.tzinfo else value.replace(tzinfo=UTC)
    return aware.astimezone(UTC).isoformat().replace("+00:00", "Z")


UtcDatetime = Annotated[datetime, PlainSerializer(_as_utc_iso, return_type=str)]

# v1.<base64 of a 12-byte IV>.<base64 of ciphertext+16-byte tag>
CIPHERTEXT_PATTERN = re.compile(
    r"^v1\.[A-Za-z0-9+/]{16}\.[A-Za-z0-9+/]{24,}={0,2}$"
)

Ciphertext = Annotated[
    str,
    StringConstraints(pattern=CIPHERTEXT_PATTERN.pattern, max_length=20_000_000),
]

Base64Key = Annotated[
    str, StringConstraints(pattern=r"^[A-Za-z0-9+/]{43}=$")  # 32 bytes
]

Base64Salt = Annotated[
    str, StringConstraints(pattern=r"^[A-Za-z0-9+/]{22}==$")  # 16 bytes
]

# The address is only ever an account identifier: this app sends no mail and
# has no internet access, so deliverability checks would be meaningless. A
# permissive syntax check keeps self-hosted addresses such as
# admin@vault.local or me@nas.lan usable.
Email = Annotated[
    str,
    StringConstraints(
        pattern=r"^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s.]{2,63}$",
        max_length=320,
        strip_whitespace=True,
    ),
]

Uuid = Annotated[
    str,
    StringConstraints(
        pattern=r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$"
    ),
]


class ApiModel(BaseModel):
    """Base for every payload.

    JSON is camelCase on the wire and snake_case in Python. ``extra="forbid"``
    means an unexpected field is a 422 rather than something silently ignored.
    """

    model_config = ConfigDict(
        extra="forbid",
        populate_by_name=True,
        alias_generator=to_camel,
    )


class KdfParams(ApiModel):
    """Client-side key derivation parameters, stored verbatim per user.

    Minimums are enforced here so a tampered or downgraded client cannot
    register an account whose master key is cheap to brute-force.
    """

    alg: Literal["argon2id"] = "argon2id"
    v: Literal[19] = 19
    m: int = Field(default=65536, ge=65536, le=1048576)  # KiB
    t: int = Field(default=3, ge=3, le=10)
    p: int = Field(default=1, ge=1, le=4)
    length: Literal[32] = Field(default=32, alias="len")


class ErrorBody(ApiModel):
    code: str
    message: str


class ErrorResponse(ApiModel):
    error: ErrorBody
