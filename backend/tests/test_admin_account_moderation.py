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


def test_admin_can_activate_disabled_account_with_audit_history(db, client):
    add_user(db, 1, UserRole.admin)
    target = add_user(db, 2, UserRole.business_staff, AccountStatus.disabled)

    response = client.patch(
        "/api/v1/admin/accounts/2/status",
        headers=headers(1),
        json={"account_status": "active", "reason": "Activation approved"},
    )

    assert response.status_code == 200
    assert response.json()["data"]["account_status"] == "active"
    db.refresh(target)
    assert target.account_status == AccountStatus.active
    history = db.scalars(
        select(StatusHistory).where(StatusHistory.entity_type == "user_account")
    ).all()
    assert [(row.old_status, row.new_status, row.change_reason) for row in history] == [
        ("disabled", "active", "Activation approved")
    ]


def test_disabled_account_cannot_be_suspended_without_changing_status_or_audit_history(
    db, client
):
    add_user(db, 1, UserRole.admin)
    target = add_user(db, 2, UserRole.business_staff, AccountStatus.disabled)
    prior_history = StatusHistory(
        entity_type="user_account",
        entity_id=target.user_id,
        old_status="active",
        new_status="disabled",
        changed_by_user_id=1,
        change_reason="Account disabled during setup",
    )
    db.add(prior_history)
    db.commit()
    before = [
        (row.status_history_id, row.old_status, row.new_status, row.change_reason)
        for row in db.scalars(
            select(StatusHistory)
            .where(StatusHistory.entity_type == "user_account")
            .order_by(StatusHistory.status_history_id)
        )
    ]

    response = client.patch(
        "/api/v1/admin/accounts/2/status",
        headers=headers(1),
        json={"account_status": "suspended", "reason": "Policy review"},
    )

    assert response.status_code == 409
    db.refresh(target)
    assert target.account_status == AccountStatus.disabled
    after = [
        (row.status_history_id, row.old_status, row.new_status, row.change_reason)
        for row in db.scalars(
            select(StatusHistory)
            .where(StatusHistory.entity_type == "user_account")
            .order_by(StatusHistory.status_history_id)
        )
    ]
    assert after == before


@pytest.mark.parametrize("role", [UserRole.business_staff, UserRole.ngo_staff])
def test_non_admin_cannot_change_account_status_or_audit_state(db, client, role):
    add_user(db, 1, role)
    target = add_user(db, 2, UserRole.business_staff)

    listing = client.get("/api/v1/admin/accounts", headers=headers(1))

    response = client.patch(
        "/api/v1/admin/accounts/2/status",
        headers=headers(1),
        json={"account_status": "suspended", "reason": "Not allowed"},
    )

    assert listing.status_code == 403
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


def test_account_listing_is_admin_only_and_excludes_sensitive_fields(db, client):
    add_user(db, 1, UserRole.admin)
    add_user(db, 2, UserRole.business_staff)

    response = client.get("/api/v1/admin/accounts", headers=headers(1))

    assert response.status_code == 200
    data = response.json()["data"]
    assert len(data) == 1
    assert data[0]["user_id"] == 2
    assert not {"password", "password_hash", "phone", "reset_token"}.intersection(data[0])


def test_account_listing_rejects_unauthenticated_request(db, client):
    response = client.get("/api/v1/admin/accounts")

    assert response.status_code == 401


def test_suspended_admin_cannot_list_or_moderate_accounts(db, client):
    add_user(db, 1, UserRole.admin, AccountStatus.suspended)
    target = add_user(db, 2, UserRole.business_staff)

    listing = client.get("/api/v1/admin/accounts", headers=headers(1))
    update = client.patch(
        "/api/v1/admin/accounts/2/status",
        headers=headers(1),
        json={"account_status": "suspended", "reason": "Policy review"},
    )

    assert listing.status_code == 403
    assert update.status_code == 403
    assert target.account_status == AccountStatus.active
    assert db.scalars(select(StatusHistory)).all() == []


def test_nonexistent_target_account_returns_404(db, client):
    add_user(db, 1, UserRole.admin)

    response = client.patch(
        "/api/v1/admin/accounts/999/status",
        headers=headers(1),
        json={"account_status": "suspended", "reason": "Policy review"},
    )

    assert response.status_code == 404
    assert db.scalars(select(StatusHistory)).all() == []


@pytest.mark.parametrize(
    "payload",
    [
        {"account_status": "disabled", "reason": "Policy review"},
        {"account_status": "unknown", "reason": "Policy review"},
        {"account_status": "suspended", "reason": "short"},
        {"account_status": "suspended", "reason": "   "},
        {"account_status": "suspended", "reason": "r" * 2001},
        {"account_status": "suspended", "reason": "Policy review", "extra": True},
    ],
)
def test_invalid_status_or_reason_is_rejected_without_mutation(db, client, payload):
    add_user(db, 1, UserRole.admin)
    target = add_user(db, 2, UserRole.business_staff)

    response = client.patch(
        "/api/v1/admin/accounts/2/status", headers=headers(1), json=payload
    )

    assert response.status_code == 422
    assert target.account_status == AccountStatus.active
    assert db.scalars(select(StatusHistory)).all() == []


@pytest.mark.parametrize("reason", ["r" * 10, "r" * 2000])
def test_moderation_reason_accepts_contract_boundaries(db, client, reason):
    add_user(db, 1, UserRole.admin)
    add_user(db, 2, UserRole.business_staff)

    response = client.patch(
        "/api/v1/admin/accounts/2/status",
        headers=headers(1),
        json={"account_status": "suspended", "reason": reason},
    )

    assert response.status_code == 200


def test_repeated_same_status_update_does_not_add_audit_record(db, client):
    add_user(db, 1, UserRole.admin)
    add_user(db, 2, UserRole.business_staff)
    payload = {"account_status": "suspended", "reason": "Policy review"}

    first = client.patch("/api/v1/admin/accounts/2/status", headers=headers(1), json=payload)
    second = client.patch(
        "/api/v1/admin/accounts/2/status",
        headers=headers(1),
        json={"account_status": "suspended", "reason": "Repeated request"},
    )

    assert first.status_code == second.status_code == 200
    history = db.scalars(
        select(StatusHistory).where(StatusHistory.entity_type == "user_account")
    ).all()
    assert len(history) == 1
    assert history[0].change_reason == "Policy review"


def test_suspended_user_cannot_use_previously_issued_token_on_protected_endpoint(db, client):
    user = add_user(db, 1, UserRole.business_staff)
    previously_issued_token = headers(user.user_id)
    user.account_status = AccountStatus.suspended
    db.commit()

    response = client.get("/api/v1/auth/me", headers=previously_issued_token)

    assert response.status_code == 403


def test_admin_history_is_reviewable(db, client):
    add_user(db, 1, UserRole.admin)
    add_user(db, 2, UserRole.business_staff)
    add_user(db, 3, UserRole.ngo_staff)

    response = client.patch(
        "/api/v1/admin/accounts/2/status",
        headers=headers(1),
        json={
            "account_status": "suspended",
            "reason": "Policy review",
        },
    )

    assert response.status_code == 200

    db.add_all([
        StatusHistory(
            entity_type="organization",
            entity_id=10,
            old_status="pending",
            new_status="approved",
            changed_by_user_id=1,
            change_reason="Evidence approved",
        ),
        StatusHistory(
            entity_type="organization_document",
            entity_id=11,
            old_status="pending",
            new_status="rejected",
            changed_by_user_id=1,
            change_reason="Evidence unreadable",
        ),
        StatusHistory(
            entity_type="organization",
            entity_id=20,
            old_status=None,
            new_status="pending",
            changed_by_user_id=3,
            change_reason="Application submitted",
        ),
    ])

    db.commit()

    url = "/api/v1/admin/history"

    response = client.get(
        url,
        headers=headers(1),
        params={"page_size": 2},
    )

    assert response.status_code == 200

    body = response.json()

    assert body["pagination"]["total_items"] == 3
    assert body["pagination"]["total_pages"] == 2
    assert len(body["data"]) == 2

    next_page = client.get(
        url,
        headers=headers(1),
        params={"page": 2, "page_size": 2},
    )

    assert next_page.status_code == 200

    entries = body["data"] + next_page.json()["data"]

    assert len({
        entry["status_history_id"]
        for entry in entries
    }) == 3

    assert all(
        entry["changed_by_user_id"] == 1
        for entry in entries
    )

    filtered = client.get(
        url,
        headers=headers(1),
        params={"entity_type": "user_account"},
    )

    assert filtered.status_code == 200

    entry = filtered.json()["data"][0]

    assert entry["entity_id"] == 2
    assert entry["old_status"] == "active"
    assert entry["new_status"] == "suspended"
    assert entry["changed_by_user_id"] == 1
    assert entry["changed_by_name"] == "User1 Test"
    assert entry["change_reason"] == "Policy review"
    assert entry["changed_at"]

    assert "password_hash" not in entry
    assert "email" not in entry


def test_admin_history_requires_active_admin(db, client):
    add_user(db, 1, UserRole.admin)
    add_user(db, 2, UserRole.business_staff)
    add_user(db, 3, UserRole.ngo_staff)
    add_user(
        db,
        4,
        UserRole.admin,
        AccountStatus.suspended,
    )

    url = "/api/v1/admin/history"

    assert client.get(url).status_code == 401

    for user_id in (2, 3, 4):
        response = client.get(
            url,
            headers=headers(user_id),
        )

        assert response.status_code == 403

    response = client.get(
        url,
        headers=headers(1),
    )

    assert response.status_code == 200


def test_admin_history_rejects_invalid_filters(db, client):
    add_user(db, 1, UserRole.admin)

    url = "/api/v1/admin/history"

    for params in (
        {"entity_type": "invalid"},
        {"page": 0},
        {"page_size": 101},
    ):
        response = client.get(
            url,
            headers=headers(1),
            params=params,
        )

        assert response.status_code == 422



@pytest.mark.parametrize("reason", ["\x00Policy review", "Policy\x00 review", "Policy review\x00"])
def test_moderation_rejects_null_reason_without_status_or_history_mutation(db, client, reason):
    add_user(db, 1, UserRole.admin)
    target = add_user(db, 2, UserRole.business_staff)

    response = client.patch(
        "/api/v1/admin/accounts/2/status",
        headers=headers(1),
        json={"account_status": "suspended", "reason": reason},
    )

    assert response.status_code == 422
    error = response.json()["error"]
    assert error["code"] == "VALIDATION_ERROR"
    assert "reason" in {item["field"] for item in error["fields"]}
    db.refresh(target)
    assert target.account_status == AccountStatus.active
    assert db.scalars(select(StatusHistory)).all() == []
