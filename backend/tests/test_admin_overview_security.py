
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import create_engine
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.core.security import create_access_token
from app.db.session import get_db
from app.main import app

from app.db.models.user import (
    User,
    UserRole,
    AccountStatus,
)
from app.db.models.organization import Organization
from app.db.models.donation import Donation
from app.db.models.donation_request import DonationRequest


NOW = datetime(2026, 12, 9, 10, 0, tzinfo=timezone.utc)

ADMIN_ENDPOINTS = [
    "/api/v1/admin/overview",
    "/api/v1/admin/users",
    "/api/v1/admin/organizations",
    "/api/v1/admin/donations",
    "/api/v1/admin/requests",
]

LIST_ENDPOINTS = [
    "/api/v1/admin/users",
    "/api/v1/admin/organizations",
    "/api/v1/admin/donations",
    "/api/v1/admin/requests",
]


# ==========================================================
# Isolated Test Database
# ==========================================================

@compiles(JSONB, "sqlite")
def compile_jsonb_for_sqlite(element, compiler, **kwargs):
    return "JSON"


@pytest.fixture
def db():
    engine = create_engine(
        "sqlite://",
        poolclass=StaticPool,
        connect_args={"check_same_thread": False},
    )

    try:
        User.__table__.create(engine)
        Organization.__table__.create(engine)
        Donation.__table__.create(engine)
        DonationRequest.__table__.create(engine)

        with Session(engine) as session:
            yield session

    finally:
        engine.dispose()


@pytest.fixture
def client(db, monkeypatch):
    monkeypatch.setattr(
        settings,
        "secret_key",
        SecretStr("meal143-test-only-nonproduction-secret"),
    )

    monkeypatch.setitem(
        app.dependency_overrides,
        get_db,
        lambda: db,
    )

    with TestClient(
        app,
        follow_redirects=False,
    ) as test_client:
        yield test_client


# ==========================================================
# Authentication Helpers
# ==========================================================

def create_user(
    db,
    user_id=1,
    role=UserRole.admin,
    account_status=AccountStatus.active,
):
    user = User(
        user_id=user_id,
        first_name=f"Test{user_id}",
        last_name="User",
        email=f"meal143-user{user_id}@example.com",
        password_hash="test-only-placeholder",
        role=role,
        account_status=account_status,
        created_at=NOW,
        updated_at=NOW,
    )

    db.add(user)
    db.commit()

    return user


def auth_headers(user_id=1):
    token = create_access_token(user_id)

    return {
        "Authorization": f"Bearer {token}"
    }


# ==========================================================
# Missing Authentication
# ==========================================================

@pytest.mark.parametrize("endpoint", ADMIN_ENDPOINTS)
def test_missing_token_rejected(client, endpoint):
    response = client.get(endpoint)

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "AUTH_REQUIRED"


# ==========================================================
# Invalid Authentication
# ==========================================================

@pytest.mark.parametrize("endpoint", ADMIN_ENDPOINTS)
def test_invalid_token_rejected(client, endpoint):
    response = client.get(
        endpoint,
        headers={
            "Authorization": "Bearer invalid-token"
        },
    )

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "AUTH_REQUIRED"


@pytest.mark.parametrize("endpoint", ADMIN_ENDPOINTS)
def test_nonexistent_user_rejected(client, endpoint):
    response = client.get(
        endpoint,
        headers=auth_headers(999999),
    )

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "AUTH_REQUIRED"


# ==========================================================
# Role-Based Access Control
# ==========================================================

@pytest.mark.parametrize("endpoint", ADMIN_ENDPOINTS)
@pytest.mark.parametrize(
    "role",
    [
        UserRole.business_staff,
        UserRole.ngo_staff,
        UserRole.volunteer,
    ],
)
def test_non_admin_roles_rejected(
    db,
    client,
    endpoint,
    role,
):
    create_user(
        db,
        role=role,
        account_status=AccountStatus.active,
    )

    response = client.get(
        endpoint,
        headers=auth_headers(),
    )

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "FORBIDDEN"


# ==========================================================
# Inactive Admin Accounts
# ==========================================================

@pytest.mark.parametrize("endpoint", ADMIN_ENDPOINTS)
@pytest.mark.parametrize(
    "account_status",
    [
        AccountStatus.suspended,
        AccountStatus.disabled,
    ],
)
def test_inactive_admin_rejected(
    db,
    client,
    endpoint,
    account_status,
):
    create_user(
        db,
        role=UserRole.admin,
        account_status=account_status,
    )

    response = client.get(
        endpoint,
        headers=auth_headers(),
    )

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "FORBIDDEN"


# ==========================================================
# Authorized Admin Access
# ==========================================================

@pytest.mark.parametrize("endpoint", ADMIN_ENDPOINTS)
def test_active_admin_allowed(
    db,
    client,
    endpoint,
):
    create_user(db)

    response = client.get(
        endpoint,
        headers=auth_headers(),
    )

    assert response.status_code == 200
    assert "data" in response.json()


# ==========================================================
# Account Status Changes After Token Issuance
# ==========================================================

@pytest.mark.parametrize("endpoint", ADMIN_ENDPOINTS)
@pytest.mark.parametrize(
    "new_status",
    [
        AccountStatus.suspended,
        AccountStatus.disabled,
    ],
)
def test_existing_token_rejected_after_account_deactivation(
    db,
    client,
    endpoint,
    new_status,
):
    user = create_user(db)
    headers = auth_headers()

    initial_response = client.get(
        endpoint,
        headers=headers,
    )

    assert initial_response.status_code == 200

    user.account_status = new_status
    db.commit()

    response = client.get(
        endpoint,
        headers=headers,
    )

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "FORBIDDEN"


# ==========================================================
# Role Changes After Token Issuance
# ==========================================================

@pytest.mark.parametrize("endpoint", ADMIN_ENDPOINTS)
def test_existing_token_rejected_after_role_change(
    db,
    client,
    endpoint,
):
    user = create_user(db)
    headers = auth_headers()

    initial_response = client.get(
        endpoint,
        headers=headers,
    )

    assert initial_response.status_code == 200

    user.role = UserRole.business_staff
    db.commit()

    response = client.get(
        endpoint,
        headers=headers,
    )

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "FORBIDDEN"


# ==========================================================
# Invalid Query Parameter Protection
# ==========================================================

@pytest.mark.parametrize("endpoint", LIST_ENDPOINTS)
@pytest.mark.parametrize(
    "params",
    [
        {"page": 0},
        {"page": -1},
        {"page_size": 0},
        {"page_size": 101},
        {"page": "invalid"},
        {"unknown_parameter": "test"},
        {"search": "a" * 181},
        {
            "page": 2**63 + 1,
            "page_size": 100,
        },
    ],
)
def test_invalid_query_parameters_rejected(
    db,
    client,
    endpoint,
    params,
):
    create_user(db)

    response = client.get(
        endpoint,
        headers=auth_headers(),
        params=params,
    )

    assert response.status_code == 422

# ==========================================================
# Admin User Listing API Tests
# ==========================================================

USER_LIST_ENDPOINT = "/api/v1/admin/users"


@pytest.mark.parametrize(
    "params",
    [
        {"role": "invalid"},
        {"role": ""},
        {"role": "super_admin"},
        {"account_status": "invalid"},
        {"account_status": ""},
        {"account_status": "deleted"},
        {"search": ""},
        {"search": "   "},
    ],
)
def test_invalid_user_query_parameters(
    db,
    client,
    params,
):
    create_user(db)

    response = client.get(
        USER_LIST_ENDPOINT,
        headers=auth_headers(),
        params=params,
    )

    assert response.status_code == 422


def test_admin_user_listing_response_privacy(
    db,
    client,
):
    create_user(db)

    user = create_user(
        db,
        user_id=2,
        role=UserRole.business_staff,
    )

    user.phone = "0700000000"
    db.commit()

    response = client.get(
        USER_LIST_ENDPOINT,
        headers=auth_headers(),
    )

    assert response.status_code == 200

    payload = response.json()

    assert len(payload["data"]) == 2

    for record in payload["data"]:
        assert set(record.keys()) == {
            "user_id",
            "first_name",
            "last_name",
            "email",
            "role",
            "account_status",
            "created_at",
            "updated_at",
        }

        assert "password_hash" not in record
        assert "phone" not in record

    assert "test-only-placeholder" not in response.text
    assert "0700000000" not in response.text

    assert payload["pagination"] == {
        "page": 1,
        "page_size": 20,
        "total_items": 2,
        "total_pages": 1,
    }

def test_admin_user_listing_combined_filters(
    db,
    client,
):
    create_user(db)

    create_user(
        db,
        user_id=2,
        role=UserRole.business_staff,
    )

    create_user(
        db,
        user_id=3,
        role=UserRole.business_staff,
        account_status=AccountStatus.suspended,
    )

    create_user(
        db,
        user_id=4,
        role=UserRole.ngo_staff,
    )

    response = client.get(
        USER_LIST_ENDPOINT,
        headers=auth_headers(),
        params={
            "role": "business_staff",
            "account_status": "active",
            "search": "TEST2",
        },
    )

    assert response.status_code == 200

    payload = response.json()

    assert [
        record["user_id"]
        for record in payload["data"]
    ] == [2]

    assert payload["pagination"]["total_items"] == 1


def test_admin_user_listing_pagination(
    db,
    client,
):
    create_user(db)

    for user_id in range(2, 6):
        create_user(
            db,
            user_id=user_id,
            role=UserRole.business_staff,
        )

    response = client.get(
        USER_LIST_ENDPOINT,
        headers=auth_headers(),
        params={
            "page": 2,
            "page_size": 2,
        },
    )

    assert response.status_code == 200

    payload = response.json()

    assert [
        record["user_id"]
        for record in payload["data"]
    ] == [3, 2]

    assert payload["pagination"] == {
        "page": 2,
        "page_size": 2,
        "total_items": 5,
        "total_pages": 3,
    }


def test_admin_user_listing_no_matches(
    db,
    client,
):
    create_user(db)

    response = client.get(
        USER_LIST_ENDPOINT,
        headers=auth_headers(),
        params={
            "search": "nonexistent-user",
        },
    )

    assert response.status_code == 200

    assert response.json() == {
        "data": [],
        "pagination": {
            "page": 1,
            "page_size": 20,
            "total_items": 0,
            "total_pages": 0,
        },
    }
