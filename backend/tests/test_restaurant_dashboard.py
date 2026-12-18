from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from sqlalchemy import create_engine, select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.core.security import create_access_token
from app.db.session import get_db
from app.main import app

from app.db.models.user import User, UserRole, AccountStatus
from app.db.models.organization import (
    Organization,
    OrganizationMembership,
    OrganizationType,
    VerificationStatus,
    MembershipRole,
    MemberStatus,
)
from app.db.models.donation import Donation, DonationStatus


DASHBOARD = "/api/v1/restaurant/dashboard"
DONATIONS = "/api/v1/restaurant/donations"
ENDPOINTS = [DASHBOARD, DONATIONS]

NOW = datetime(2030, 1, 1, tzinfo=timezone.utc)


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
        OrganizationMembership.__table__.create(engine)
        Donation.__table__.create(engine)

        with Session(engine) as session:
            yield session
    finally:
        engine.dispose()


@pytest.fixture
def client(db, monkeypatch):
    monkeypatch.setattr(
        settings,
        "secret_key",
        SecretStr("meal234-test-only-nonproduction-secret"),
    )

    monkeypatch.setitem(
        app.dependency_overrides,
        get_db,
        lambda: db,
    )

    with TestClient(app) as test_client:
        yield test_client


def headers(user_id=1):
    return {
        "Authorization": f"Bearer {create_access_token(user_id)}"
    }


def add_business(db, user_id, organization_id):
    user = User(
        user_id=user_id,
        first_name="QA",
        last_name="Restaurant",
        email=f"meal234-{user_id}@example.com",
        password_hash="test-only-placeholder",
        role=UserRole.business_staff,
        account_status=AccountStatus.active,
    )

    organization = Organization(
        organization_id=organization_id,
        name=f"Restaurant {organization_id}",
        type=OrganizationType.restaurant,
        contact_email=f"org-{organization_id}@example.com",
        address_line="Test Street",
        city="Colombo",
        submitted_at=NOW,
        verification_status=VerificationStatus.approved,
    )

    membership = OrganizationMembership(
        membership_id=user_id,
        organization_id=organization_id,
        user_id=user_id,
        membership_role=MembershipRole.owner,
        member_status=MemberStatus.active,
    )

    db.add_all([user, organization, membership])
    db.commit()


def add_donation(db, donation_id, organization_id, status):
    allocated = (
        10 if status in (
            DonationStatus.collected,
            DonationStatus.fully_allocated,
        )
        else 5 if status == DonationStatus.partially_allocated
        else 0
    )

    db.add(Donation(
        donation_id=donation_id,
        organization_id=organization_id,
        created_by_user_id=1 if organization_id == 10 else 2,
        title=f"QA Donation {donation_id}",
        category="cooked_meals",
        total_quantity=10,
        allocated_quantity=allocated,
        quantity_unit="portions",
        available_from=NOW,
        pickup_deadline=NOW + timedelta(hours=3),
        pickup_address="Test Street",
        pickup_city="Colombo",
        status=status,
        created_at=NOW,
        updated_at=NOW,
    ))

    db.commit()


@pytest.fixture
def owner(db):
    add_business(db, 1, 10)
    return db.get(User, 1)


@pytest.fixture
def records(db, owner):
    add_business(db, 2, 20)

    for index, status in enumerate(DonationStatus, start=1):
        add_donation(db, index, 10, status)

    add_donation(db, 100, 20, DonationStatus.available)


@pytest.mark.parametrize("endpoint", ENDPOINTS)
def test_missing_authentication(client, endpoint):
    response = client.get(endpoint)
    assert response.status_code == 401


@pytest.mark.parametrize("endpoint", ENDPOINTS)
def test_invalid_token(client, endpoint):
    response = client.get(
        endpoint,
        headers={"Authorization": "Bearer invalid-token"},
    )
    assert response.status_code == 401


@pytest.mark.parametrize("endpoint", ENDPOINTS)
@pytest.mark.parametrize("role", [
    UserRole.admin,
    UserRole.ngo_staff,
    UserRole.volunteer,
])
def test_unsupported_roles(db, owner, client, endpoint, role):
    owner.role = role
    db.commit()

    response = client.get(endpoint, headers=headers())
    assert response.status_code == 403


@pytest.mark.parametrize("endpoint", ENDPOINTS)
@pytest.mark.parametrize("status", [
    AccountStatus.suspended,
    AccountStatus.disabled,
])
def test_inactive_accounts(db, owner, client, endpoint, status):
    owner.account_status = status
    db.commit()

    response = client.get(endpoint, headers=headers())
    assert response.status_code == 403


@pytest.mark.parametrize("endpoint", ENDPOINTS)
@pytest.mark.parametrize("status", [
    VerificationStatus.pending,
    VerificationStatus.rejected,
    VerificationStatus.suspended,
])
def test_unapproved_organizations(db, owner, client, endpoint, status):
    organization = db.get(Organization, 10)
    organization.verification_status = status
    db.commit()

    response = client.get(endpoint, headers=headers())
    assert response.status_code == 403


@pytest.mark.parametrize("endpoint", ENDPOINTS)
@pytest.mark.parametrize("status", [
    MemberStatus.invited,
    MemberStatus.removed,
])
def test_inactive_membership(db, owner, client, endpoint, status):
    membership = db.get(OrganizationMembership, 1)
    membership.member_status = status
    db.commit()

    response = client.get(endpoint, headers=headers())
    assert response.status_code == 403


@pytest.mark.parametrize("endpoint", ENDPOINTS)
def test_invalid_membership_role(db, owner, client, endpoint):
    membership = db.get(OrganizationMembership, 1)
    membership.membership_role = MembershipRole.collector
    db.commit()

    response = client.get(endpoint, headers=headers())
    assert response.status_code == 403


@pytest.mark.parametrize("endpoint", ENDPOINTS)
def test_bakery_is_not_authorized_for_restaurant_dashboard(db, owner, client, endpoint):
    organization = db.get(Organization, 10)
    organization.type = OrganizationType.bakery
    db.commit()

    response = client.get(endpoint, headers=headers())
    assert response.status_code == 403


def test_dashboard_statistics_are_organization_scoped(client, records):
    response = client.get(DASHBOARD, headers=headers())

    assert response.status_code == 200

    data = response.json()["data"]

    assert data["total"] == 7
    assert data["active"] == 3
    assert len(response.json()["recent_donations"]) == 5
    assert all(
        item["organization_id"] == 10
        for item in response.json()["recent_donations"]
    )

    for status in DonationStatus:
        assert data[status.value] == 1


def test_other_organization_has_separate_statistics(client, records):
    response = client.get(DASHBOARD, headers=headers(2))

    assert response.status_code == 200
    assert response.json()["data"]["total"] == 1
    assert response.json()["data"]["available"] == 1


def test_list_only_returns_owned_donations(client, records):
    response = client.get(DONATIONS, headers=headers())

    assert response.status_code == 200

    payload = response.json()

    assert len(payload["data"]) == 7
    assert payload["pagination"]["total_items"] == 7
    assert payload["data"][0]["remaining_quantity"] == "10.00"
    assert payload["data"][4]["remaining_quantity"] == "5.00"

    assert all(
        record["organization_id"] == 10
        for record in payload["data"]
    )

    assert [
        record["donation_id"] for record in payload["data"]
    ] == [7, 6, 5, 4, 3, 2, 1]


@pytest.mark.parametrize("status", list(DonationStatus))
def test_status_filter(client, records, status):
    response = client.get(
        DONATIONS,
        headers=headers(),
        params={"status": status.value},
    )

    assert response.status_code == 200

    payload = response.json()

    assert len(payload["data"]) == 1
    assert payload["data"][0]["status"] == status.value
    assert payload["data"][0]["organization_id"] == 10
    assert payload["pagination"]["total_items"] == 1


def test_pagination(client, records):
    response = client.get(
        DONATIONS,
        headers=headers(),
        params={"page": 2, "page_size": 3},
    )

    assert response.status_code == 200

    payload = response.json()

    assert [
        record["donation_id"] for record in payload["data"]
    ] == [4, 3, 2]

    assert payload["pagination"] == {
        "page": 2,
        "page_size": 3,
        "total_items": 7,
        "total_pages": 3,
    }


@pytest.mark.parametrize("params", [
    {"page": 0},
    {"page": -1},
    {"page_size": 0},
    {"page_size": 101},
    {"status": "unsupported"},
    {"sort": "organization_id"},
    {"organization_id": 20},
    {"unknown_parameter": "test"},
    {"page": 2**63 + 1, "page_size": 100},
])
def test_invalid_query_parameters(client, owner, params):
    response = client.get(
        DONATIONS,
        headers=headers(),
        params=params,
    )

    assert response.status_code == 422


def test_sorting_by_pickup_deadline(client, records):
    response = client.get(
        DONATIONS,
        headers=headers(),
        params={"sort": "pickup_deadline"},
    )

    assert response.status_code == 200
    deadlines = [
        record["pickup_deadline"] for record in response.json()["data"]
    ]
    assert deadlines == sorted(deadlines)


def test_out_of_range_page(client, records):
    response = client.get(
        DONATIONS,
        headers=headers(),
        params={"page": 99, "page_size": 3},
    )

    assert response.status_code == 200
    assert response.json()["data"] == []
    assert response.json()["pagination"]["total_items"] == 7


def test_empty_dashboard(client, owner):
    response = client.get(DASHBOARD, headers=headers())

    assert response.status_code == 200
    assert all(
        value == 0
        for value in response.json()["data"].values()
    )
    assert response.json()["recent_donations"] == []


def test_empty_listing(client, owner):
    response = client.get(DONATIONS, headers=headers())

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
