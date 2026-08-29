"""Liveness/readiness endpoint.

Deliberately says almost nothing: an unauthenticated caller learns whether the
service is up, and the version, and nothing about the data or configuration.
"""

from __future__ import annotations

from fastapi import APIRouter, Response, status

from app import __version__
from app.db import database_is_reachable

router = APIRouter(tags=["health"])


@router.get("/health")
def health(response: Response) -> dict[str, str]:
    if not database_is_reachable():
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
        return {"status": "error", "version": __version__}
    return {"status": "ok", "version": __version__}
