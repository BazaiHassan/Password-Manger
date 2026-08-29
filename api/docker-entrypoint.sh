#!/bin/sh
set -eu

# Schema migrations run before the first request is ever served.
alembic upgrade head

exec uvicorn app.main:app \
    --host 0.0.0.0 \
    --port 8000 \
    --no-server-header \
    --proxy-headers \
    --forwarded-allow-ips '*'
