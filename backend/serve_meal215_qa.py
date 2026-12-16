"""Run Swagger QA against a verified local PostgreSQL test database only."""

import argparse
from collections.abc import Generator
from contextlib import contextmanager

import uvicorn
from fastapi import Depends, HTTPException
from fastapi.responses import PlainTextResponse
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import get_db
from app.main import app

TEST_DATABASE = "meal_connect_test"
LOOPBACK = {"localhost", "127.0.0.1", "::1"}


def require_test_database_url() -> None:
    if settings.database_url is None:
        raise SystemExit("Set DATABASE_URL to local PostgreSQL meal_connect_test.")
    url = make_url(settings.database_url.get_secret_value())
    if (
        url.get_backend_name() != "postgresql"
        or url.host not in LOOPBACK
        or url.database != TEST_DATABASE
        or {"host", "hostaddr", "service", "dbname"}.intersection(url.query)
    ):
        raise SystemExit("Set DATABASE_URL to local PostgreSQL meal_connect_test.")


def verified_test_db() -> Generator[Session, None, None]:
    # The startup check and every API request use the application's DB provider.
    with contextmanager(get_db)() as db:
        database, host = db.execute(
            text("SELECT current_database(), host(inet_server_addr())")
        ).one()
        if database != TEST_DATABASE or host not in {"127.0.0.1", "::1"}:
            raise HTTPException(status_code=503, detail="Local QA database verification failed.")
        yield db


def ready(_db: Session = Depends(verified_test_db)) -> str:
    return TEST_DATABASE


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8001)
    args = parser.parse_args()

    require_test_database_url()
    with contextmanager(verified_test_db)():
        pass

    app.dependency_overrides[get_db] = verified_test_db
    app.add_api_route(
        "/__meal215_qa__/ready",
        ready,
        response_class=PlainTextResponse,
        include_in_schema=False,
    )
    uvicorn.run(app, host="127.0.0.1", port=args.port)


if __name__ == "__main__":
    main()
