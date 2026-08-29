# syntax=docker/dockerfile:1

# --- build stage: resolve and install dependencies ------------------------
FROM python:3.12-slim AS builder

ENV PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PYTHONDONTWRITEBYTECODE=1

WORKDIR /src
COPY pyproject.toml ./
COPY app ./app
RUN pip install --prefix=/install .

# --- test stage: same deps plus the test tooling --------------------------
FROM builder AS test

RUN pip install --no-cache-dir ".[dev]"
WORKDIR /srv
COPY . .
ENV PYTHONPATH=/srv PYTHONDONTWRITEBYTECODE=1
# The coverage floor is enforced here so a regression fails the build,
# not only the reviewer's attention.
CMD ["pytest", "--cov=app", "--cov-report=term-missing", "--cov-fail-under=80"]

# --- runtime stage --------------------------------------------------------
FROM python:3.12-slim AS runtime

RUN groupadd --gid 10001 app \
    && useradd --uid 10001 --gid 10001 --no-create-home --shell /usr/sbin/nologin app \
    && mkdir -p /data \
    && chown 10001:10001 /data

COPY --from=builder /install /usr/local

WORKDIR /srv
COPY alembic.ini ./
COPY alembic ./alembic
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH=/usr/local/bin:$PATH

USER 10001:10001
EXPOSE 8000
ENTRYPOINT ["docker-entrypoint.sh"]
