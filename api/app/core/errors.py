"""Uniform error envelope.

Every failure leaves the API as ``{"error": {"code": ..., "message": ...}}``.
Messages are static, human-readable strings chosen per code; they never echo
the request body, database state, or exception text, so an error can never
become an oracle about which e-mail exists or which item id is valid.
"""

from __future__ import annotations

import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger("app.errors")


class AppError(Exception):
    """Raised by application code to produce a controlled error response."""

    def __init__(self, status_code: int, code: str, message: str) -> None:
        super().__init__(code)
        self.status_code = status_code
        self.code = code
        self.message = message


def error_response(status_code: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={"error": {"code": code, "message": message}},
    )


_STATUS_CODES = {
    400: ("bad_request", "The request could not be processed."),
    401: ("unauthorized", "Authentication is required."),
    403: ("forbidden", "This action is not allowed."),
    404: ("not_found", "The requested resource does not exist."),
    405: ("method_not_allowed", "This method is not allowed here."),
    409: ("conflict", "The resource is in a conflicting state."),
    413: ("payload_too_large", "The request payload is too large."),
    429: ("rate_limited", "Too many requests. Try again later."),
    503: ("unavailable", "The service is temporarily unavailable."),
}


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def _app_error(_request: Request, exc: AppError) -> JSONResponse:
        return error_response(exc.status_code, exc.code, exc.message)

    @app.exception_handler(RequestValidationError)
    async def _validation_error(
        _request: Request, _exc: RequestValidationError
    ) -> JSONResponse:
        # The field-level detail is deliberately dropped: it can contain the
        # submitted values, which may be secret material.
        return error_response(
            422, "invalid_request", "The request body is not valid."
        )

    @app.exception_handler(StarletteHTTPException)
    async def _http_error(
        _request: Request, exc: StarletteHTTPException
    ) -> JSONResponse:
        code, message = _STATUS_CODES.get(
            exc.status_code, ("error", "The request could not be processed.")
        )
        return error_response(exc.status_code, code, message)

    @app.exception_handler(Exception)
    async def _unhandled(_request: Request, exc: Exception) -> JSONResponse:
        logger.error("unhandled error: %s", type(exc).__name__, exc_info=False)
        return error_response(
            500, "internal_error", "The request could not be processed."
        )
