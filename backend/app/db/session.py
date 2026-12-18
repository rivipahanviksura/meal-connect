from collections.abc import Generator
from functools import lru_cache

from sqlalchemy import create_engine
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings


@lru_cache(maxsize=1)
def get_engine() -> Engine:
    """Return the process-wide engine so SQLAlchemy can reuse its connection pool."""
    if settings.database_url is None:
        raise RuntimeError("DATABASE_URL is not configured.")

    database_url = settings.database_url.get_secret_value()

    if "YOUR_DB_USER" in database_url or "YOUR_DB_PASSWORD" in database_url:
        raise RuntimeError(
            "Replace the DATABASE_URL placeholders in backend/.env."
        )

    return create_engine(
        database_url,
        pool_pre_ping=True,
    )


@lru_cache(maxsize=1)
def get_session_factory() -> sessionmaker[Session]:
    return sessionmaker(
        bind=get_engine(),
        autoflush=False,
        autocommit=False,
    )


def get_db() -> Generator[Session, None, None]:
    db = get_session_factory()()

    try:
        yield db
    finally:
        # Sessions are request-scoped; the engine and its pool are process-scoped.
        db.close()
