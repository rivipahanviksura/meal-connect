
from datetime import datetime, timezone
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import SQLAlchemyError

from app.main import app
from app.api.dependencies import get_current_user
from app.db.session import get_db

from app.db.models.user import (
    User,
    UserRole,
    AccountStatus,
)
from app.db.models.organization import (
    Organization,
    OrganizationMembership,
    OrganizationType,
    VerificationStatus,
    MembershipRole,
    MemberStatus,
)

from datetime import timedelta

import jwt

from app.core.config import settings
from app.core.security import (
    create_access_token,
    get_secret_key,
)

ENDPOINT = "/api/v1/auth/me"


@pytest.fixture
def api_context():
    db = MagicMock()

    user = User(
        user_id=1,
        role=UserRole.business_staff,
        account_status=AccountStatus.active,
    )

    organization = Organization(
        organization_id=10,
        type=OrganizationType.restaurant,
        verification_status=VerificationStatus.approved,
        submitted_at=datetime.now(timezone.utc),
    )

    membership = OrganizationMembership(
        user_id=1,
        organization_id=10,
        membership_role=MembershipRole.owner,
        member_status=MemberStatus.active,
    )

    db.execute.return_value.all.return_value = [
        (membership, organization)
    ]

    previous_overrides = app.dependency_overrides.copy()

    app.dependency_overrides[get_current_user] = lambda: user
    app.dependency_overrides[get_db] = lambda: db

    try:
        with TestClient(app) as client:
            yield client, db, user, organization, membership
    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(previous_overrides)


def test_approved_restaurant_context(api_context):
    client, db, user, organization, membership = api_context

    response = client.get(ENDPOINT)

    assert response.status_code == 200

    data = response.json()["data"]

    assert data["user_id"] == 1
    assert data["role"] == "business_staff"
    assert data["account_status"] == "active"
    assert data["is_active"] is True
    assert data["organization_id"] == 10
    assert data["organization_type"] == "restaurant"
    assert data["membership_status"] == "active"
    assert data["membership_role"] == "owner"
    assert data["membership_active"] is True
    assert data["verification_status"] == "approved"
    assert data["application_status"] == "verified"
    assert data["can_access_organization_features"] is True


def test_approved_ngo_context(api_context):
    client, db, user, organization, membership = api_context

    user.role = UserRole.ngo_staff
    organization.type = OrganizationType.ngo

    response = client.get(ENDPOINT)

    assert response.status_code == 200

    data = response.json()["data"]

    assert data["role"] == "ngo_staff"
    assert data["organization_type"] == "ngo"
    assert data["can_access_organization_features"] is True


def test_admin_context(api_context):
    client, db, user, organization, membership = api_context

    user.role = UserRole.admin

    response = client.get(ENDPOINT)

    assert response.status_code == 200

    data = response.json()["data"]

    assert data["role"] == "admin"
    assert data["is_active"] is True
    assert data["organization_id"] is None
    assert data["can_access_organization_features"] is False

    db.execute.assert_not_called()


@pytest.mark.parametrize(
    "verification_status, application_status",
    [
        (
            VerificationStatus.pending,
            "pending_verification",
        ),
        (
            VerificationStatus.rejected,
            "rejected",
        ),
        (
            VerificationStatus.suspended,
            "suspended",
        ),
    ],
)
def test_unverified_organization_context(
    api_context,
    verification_status,
    application_status,
):
    client, db, user, organization, membership = api_context

    organization.verification_status = verification_status

    response = client.get(ENDPOINT)

    assert response.status_code == 200

    data = response.json()["data"]

    assert data["is_active"] is True
    assert data["application_status"] == application_status
    assert data["can_access_organization_features"] is False


def test_draft_applicant_context(api_context):
    client, db, user, organization, membership = api_context

    organization.submitted_at = None
    organization.verification_status = VerificationStatus.pending
    membership.member_status = MemberStatus.invited

    db.execute.return_value.all.side_effect = [
        [(membership, organization)],
        [],
    ]

    response = client.get(ENDPOINT)

    assert response.status_code == 200

    data = response.json()["data"]

    assert data["application_status"] == "draft"
    assert data["membership_active"] is False
    assert data["can_access_organization_features"] is False


def test_missing_membership(api_context):
    client, db, user, organization, membership = api_context

    db.execute.return_value.all.return_value = []

    response = client.get(ENDPOINT)

    assert response.status_code == 200

    data = response.json()["data"]

    assert data["organization_id"] is None
    assert data["membership_active"] is False
    assert data["can_access_organization_features"] is False


@pytest.mark.parametrize(
    "account_status",
    [
        status for status in AccountStatus
        if status != AccountStatus.active
    ],
)
def test_inactive_account_denied(api_context, account_status):
    client, db, user, organization, membership = api_context

    user.account_status = account_status

    response = client.get(ENDPOINT)

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "FORBIDDEN"

    db.execute.assert_not_called()


def test_invalid_membership_role(api_context):
    client, db, user, organization, membership = api_context

    membership.membership_role = MembershipRole.collector

    response = client.get(ENDPOINT)

    assert response.status_code == 200
    assert response.json()["data"][
        "can_access_organization_features"
    ] is False


def test_organization_type_mismatch(api_context):
    client, db, user, organization, membership = api_context

    organization.type = OrganizationType.ngo

    response = client.get(ENDPOINT)

    assert response.status_code == 200
    assert response.json()["data"][
        "can_access_organization_features"
    ] is False


def test_database_error_returns_safe_response(api_context):
    client, db, user, organization, membership = api_context

    db.execute.side_effect = SQLAlchemyError(
        "Sensitive database error"
    )

    response = client.get(ENDPOINT)

    assert response.status_code == 500
    assert response.json()["error"]["code"] == "INTERNAL_ERROR"
    assert "Sensitive database error" not in response.text


def test_response_excludes_sensitive_fields(api_context):
    client, db, user, organization, membership = api_context

    response = client.get(ENDPOINT)

    assert response.status_code == 200

    data = response.json()["data"]

    assert set(data) == {
        "user_id",
        "role",
        "account_status",
        "is_active",
        "organization_id",
        "organization_type",
        "membership_status",
        "membership_role",
        "membership_active",
        "verification_status",
        "application_status",
        "can_access_organization_features",
    }


def test_endpoint_does_not_modify_database(api_context):
    client, db, user, organization, membership = api_context

    response = client.get(ENDPOINT)

    assert response.status_code == 200

    db.add.assert_not_called()
    db.delete.assert_not_called()
    db.flush.assert_not_called()
    db.commit.assert_not_called()


@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"Authorization": "Bearer invalid-token"},
    ],
)
def test_unauthenticated_requests(api_context, headers):
    client, db, user, organization, membership = api_context

    # Restore the real authentication dependency.
    app.dependency_overrides.pop(get_current_user, None)

    response = client.get(ENDPOINT, headers=headers)

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "AUTH_REQUIRED"


def test_valid_access_token(api_context):
    client, db, user, organization, membership = api_context

    app.dependency_overrides.pop(get_current_user, None)

    db.get.return_value = user

    token = create_access_token(user.user_id)

    response = client.get(
        ENDPOINT,
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    assert response.json()["data"]["user_id"] == user.user_id
    assert response.json()["data"][
        "can_access_organization_features"
    ] is True

    db.get.assert_called_once_with(User, user.user_id)


def test_expired_access_token(api_context):
    client, db, user, organization, membership = api_context

    app.dependency_overrides.pop(get_current_user, None)

    expired_token = jwt.encode(
        {
            "sub": str(user.user_id),
            "exp": datetime.now(timezone.utc) - timedelta(minutes=5),
        },
        get_secret_key(),
        algorithm=settings.jwt_algorithm,
    )

    response = client.get(
        ENDPOINT,
        headers={"Authorization": f"Bearer {expired_token}"},
    )

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "AUTH_REQUIRED"

    db.get.assert_not_called()


def test_token_with_invalid_signature(api_context):
    client, db, user, organization, membership = api_context

    app.dependency_overrides.pop(get_current_user, None)

    token = jwt.encode(
        {
            "sub": str(user.user_id),
            "exp": datetime.now(timezone.utc) + timedelta(minutes=5),
        },
        "invalid-test-signing-key-" * 3,
        algorithm=settings.jwt_algorithm,
    )

    response = client.get(
        ENDPOINT,
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "AUTH_REQUIRED"

    db.get.assert_not_called()


def test_token_for_nonexistent_user(api_context):
    client, db, user, organization, membership = api_context

    app.dependency_overrides.pop(get_current_user, None)

    db.get.return_value = None

    token = create_access_token(999999)

    response = client.get(
        ENDPOINT,
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "AUTH_REQUIRED"

    db.get.assert_called_once_with(User, 999999)


def test_token_without_expiration(api_context):
    client, db, user, organization, membership = api_context

    app.dependency_overrides.pop(get_current_user, None)

    token = jwt.encode(
        {"sub": str(user.user_id)},
        get_secret_key(),
        algorithm=settings.jwt_algorithm,
    )

    response = client.get(
        ENDPOINT,
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "AUTH_REQUIRED"

    db.get.assert_not_called()


def test_valid_token_for_inactive_account(api_context):
    client, db, user, organization, membership = api_context

    app.dependency_overrides.pop(get_current_user, None)

    user.account_status = next(
        status for status in AccountStatus
        if status != AccountStatus.active
    )

    db.get.return_value = user

    token = create_access_token(user.user_id)

    response = client.get(
        ENDPOINT,
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "FORBIDDEN"

    db.execute.assert_not_called()
