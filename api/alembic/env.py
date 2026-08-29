"""Alembic environment.

Migrations run against the same SQLCipher-backed engine the app uses, built by
``app.db.build_engine`` so the key pragma is applied identically.
"""

from __future__ import annotations

from logging.config import fileConfig

from alembic import context

from app.db import build_engine
from app.models import Base

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    raise RuntimeError(
        "Offline migrations are not supported: the database is encrypted and "
        "requires a live connection to apply the key pragma."
    )


def run_migrations_online() -> None:
    connectable = build_engine()
    with connectable.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            render_as_batch=True,
            compare_type=True,
        )
        with context.begin_transaction():
            context.run_migrations()
    connectable.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
