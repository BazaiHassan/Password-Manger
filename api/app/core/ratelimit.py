"""Login throttling.

Attempts are recorded in the database rather than in process memory so a
restart cannot be used to clear the counter. Two independent subjects are
tracked for every login: the client address and a keyed hash of the account,
so neither a single noisy address nor a distributed guess at one account can
run unbounded.
"""

from __future__ import annotations

from datetime import timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session as DbSession

from app.config import Settings
from app.models import LoginAttempt, utcnow


def record_attempt(db: DbSession, subject: str) -> None:
    db.add(LoginAttempt(subject=subject, created_at=utcnow()))


def attempts_in_window(db: DbSession, subject: str, settings: Settings) -> int:
    since = utcnow() - timedelta(seconds=settings.login_rate_limit_window_seconds)
    return int(
        db.execute(
            select(func.count())
            .select_from(LoginAttempt)
            .where(LoginAttempt.subject == subject, LoginAttempt.created_at >= since)
        ).scalar_one()
    )


def is_rate_limited(db: DbSession, subjects: list[str], settings: Settings) -> bool:
    return any(
        attempts_in_window(db, subject, settings) >= settings.login_rate_limit_attempts
        for subject in subjects
    )


def clear_attempts(db: DbSession, subjects: list[str]) -> None:
    """Called after a successful login so a legitimate user is not punished."""
    db.execute(delete(LoginAttempt).where(LoginAttempt.subject.in_(subjects)))


def prune_expired(db: DbSession, settings: Settings) -> None:
    cutoff = utcnow() - timedelta(
        seconds=settings.login_rate_limit_window_seconds * 4
    )
    db.execute(delete(LoginAttempt).where(LoginAttempt.created_at < cutoff))


def retry_after_seconds(settings: Settings) -> int:
    return settings.login_rate_limit_window_seconds
