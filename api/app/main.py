"""FastAPI application factory.

Notes that matter for the threat model:

* No CORS middleware. The SPA is served from the same origin by nginx, which
  proxies /api, so cross-origin requests are neither needed nor allowed.
* No request/response body logging anywhere. Bodies carry ciphertext and
  authentication hashes; keeping them out of logs is a hard requirement.
* No interactive API docs in production: /docs and /openapi.json are off.
"""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app import __version__
from app.config import get_settings
from app.core.errors import register_error_handlers
from app.db import dispose_engine, get_engine
from app.routers import attachments, auth, folders, health, items, tags, transfer

logger = logging.getLogger("app")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    logging.basicConfig(
        level=settings.log_level.upper(),
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    # Opening the engine here turns a wrong DB_ENCRYPTION_KEY into a startup
    # failure rather than a runtime surprise on the first request.
    get_engine().connect().close()
    logger.info("api %s started", __version__)
    yield
    dispose_engine()


def create_app() -> FastAPI:
    app = FastAPI(
        title="Password Manager API",
        version=__version__,
        lifespan=lifespan,
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )
    register_error_handlers(app)
    app.include_router(health.router, prefix="/api")
    app.include_router(auth.router, prefix="/api")
    app.include_router(items.router, prefix="/api")
    app.include_router(folders.router, prefix="/api")
    app.include_router(tags.router, prefix="/api")
    app.include_router(attachments.router, prefix="/api")
    app.include_router(transfer.router, prefix="/api")
    return app


app = create_app()
