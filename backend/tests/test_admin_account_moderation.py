from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import BigInteger, create_engine, select
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.core.security import create_access_token
from app.db.models.status_history import StatusHistory
from app.db.models.user import AccountStatus, User, UserRole
from app.db.session import get_db
from app.main import app


@compiles(BigInteger, "sqlite")
def compile_bigint_sqlite(type_, compiler, **kwargs):
    return "INTEGER"


@pytest.fixture
def db():
    engine = create_engine(
        "sqlite://",
        poolclass=StaticPool,
        connect_args={"check_same_thread": False},
    )
    User.__table__.create(engine)
    StatusHistory.__table__.create(engine)
    with Session(engine) as session:
        yield session
    engine.dispose()


@pytest.fixture
def client(db, monkeypatch):
    monkeypatch.setattr(settings, "secret_key", SecretStr("meal144-test-only-secret-key-32-bytes"))
    monkeypatch.setitem(app.dependency_overrides, get_db, lambda: db)
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.pop(get_db, None)


def add_user(db, user_id, role, status=AccountStatus.active):
    user = User(
        user_id=user_id,
        first_name=f"User{user_id}",
        last_name="Test",
        email=f"user{user_id}@example.com",
        password_hash="test-only",
        role=role,
        account_status=status,
    )
    db.add(user)
    db.commit()
    return user


def headers(user_id):
    return {"Authorization": f"Bearer {create_access_token(user_id)}"}


def test_admin_can_suspend_and_reactivate_account_with_audit_history(db, client):
    add_user(db, 1, UserRole.admin)
    target = add_user(db, 2, UserRole.business_staff)

    suspended = client.patch(
        "/api/v1/admin/accounts/2/status",
        headers=headers(1),
        json={"account_status": "suspended", "reason": "Policy review"},
    )
    assert suspended.status_code == 200
    assert suspended.json()["data"]["account_status"] == "suspended"

    activated = client.patch(
        "/api/v1/admin/accounts/2/status",
        headers=headers(1),
        json={"account_status": "active", "reason": "Review completed"},
    )
    assert activated.status_code == 200
    assert activated.json()["data"]["account_status"] == "active"
    assert target.account_status == AccountStatus.active

    history = list(
        db.scalars(
            select(StatusHistory)
            .where(StatusHistory.entity_type == "user_account")
            .order_by(StatusHistory.status_history_id)
        )
    )
    assert [(row.old_status, row.new_status, row.change_reason) for row in history] == [
        ("active", "suspended", "Policy review"),
        ("suspended", "active", "Review completed"),
    ]
    assert all(row.changed_by_user_id == 1 for row in history)


@pytest.mark.parametrize("role", [UserRole.business_staff, UserRole.ngo_staff])
def test_non_admin_cannot_change_account_status_or_audit_state(db, client, role):
    add_user(db, 1, role)
    target = add_user(db, 2, UserRole.business_staff)

    response = client.patch(
        "/api/v1/admin/accounts/2/status",
        headers=headers(1),
        json={"account_status": "suspended", "reason": "Not allowed"},
    )

    assert response.status_code == 403
    db.refresh(target)
    assert target.account_status == AccountStatus.active
    assert db.scalars(select(StatusHistory)).all() == []


def test_admin_cannot_moderate_another_admin_account(db, client):
    add_user(db, 1, UserRole.admin)
    target = add_user(db, 2, UserRole.admin)

    response = client.patch(
        "/api/v1/admin/accounts/2/status",
        headers=headers(1),
        json={"account_status": "suspended", "reason": "Policy review"},
    )

    assert response.status_code == 403
    db.refresh(target)
    assert target.account_status == AccountStatus.active
    assert db.scalars(select(StatusHistory)).all() == []
