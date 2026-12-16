from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import create_access_token
from app.db.session import get_db, get_engine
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


@pytest.fixture
def db():
    url = make_url(settings.database_url.get_secret_value())

    assert url.get_backend_name() == "postgresql"
    assert url.host in ("localhost", "127.0.0.1", "::1")
    assert url.database == "meal_connect_test"

    engine = get_engine()

    try:
        with engine.connect() as connection:
            assert connection.execute(
                text("SELECT current_database()")
            ).scalar_one() == "meal_connect_test"

            connection.rollback()
            transaction = connection.begin()

            session = Session(
                bind=connection,
                join_transaction_mode="create_savepoint",
            )

            try:
                yield session
            finally:
                session.close()

                if transaction.is_active:
                    transaction.rollback()
    finally:
        engine.dispose()


@pytest.fixture
def client(db, monkeypatch):
    monkeypatch.setattr(
        settings,
        "secret_key",
        SecretStr("meal234-postgres-test-only-secret"),
    )

    monkeypatch.setitem(
        app.dependency_overrides,
        get_db,
        lambda: db,
    )

    with TestClient(app) as test_client:
        yield test_client


def create_business(db):
    unique = uuid4().hex
    now = datetime.now(timezone.utc)

    user = User(
        first_name="MEAL234",
        last_name="QA",
        email=f"meal234-{unique}@example.com",
        password_hash="test-only-placeholder",
        role=UserRole.business_staff,
        account_status=AccountStatus.active,
    )

    organization = Organization(
        name=f"MEAL234 QA {unique}",
        type=OrganizationType.restaurant,
        contact_email=f"org-{unique}@example.com",
        address_line="QA Address",
        city="Colombo",
        submitted_at=now,
        verification_status=VerificationStatus.approved,
    )

    db.add_all([user, organization])
    db.flush()

    membership = OrganizationMembership(
        user_id=user.user_id,
        organization_id=organization.organization_id,
        membership_role=MembershipRole.owner,
        member_status=MemberStatus.active,
    )

    db.add(membership)
    db.flush()

    return user.user_id, organization.organization_id


def create_donation(db, user_id, organization_id, status):
    now = datetime.now(timezone.utc)

    donation = Donation(
        organization_id=organization_id,
        created_by_user_id=user_id,
        title=f"QA Donation {uuid4().hex}",
        category="prepared_meal",
        total_quantity=10,
        allocated_quantity=0,
        quantity_unit="portions",
        status=status,
        available_from=now,
        pickup_deadline=now + timedelta(hours=4),
        pickup_address="QA Address",
        pickup_city="Colombo",
        created_at=now,
        updated_at=now,
    )

    db.add(donation)
    db.flush()

    return donation.donation_id


def headers(user_id):
    return {
        "Authorization": f"Bearer {create_access_token(user_id)}"
    }


@pytest.fixture
def dataset(db):
    owner, organization = create_business(db)
    other_owner, other_organization = create_business(db)

    first = create_donation(
        db, owner, organization, DonationStatus.draft
    )

    second = create_donation(
        db, owner, organization, DonationStatus.available
    )

    other = create_donation(
        db, other_owner, other_organization,
        DonationStatus.available,
    )

    db.commit()

    return {
        "owner": owner,
        "organization": organization,
        "first": first,
        "second": second,
        "other": other,
        "other_owner": other_owner,
    }


def test_postgres_ownership_and_statistics(client, dataset):
    auth = headers(dataset["owner"])

    response = client.get(DASHBOARD, headers=auth)

    assert response.status_code == 200
    assert response.json()["data"]["total"] == 2
    assert response.json()["data"]["draft"] == 1
    assert response.json()["data"]["available"] == 1

    response = client.get(DONATIONS, headers=auth)

    assert response.status_code == 200

    records = response.json()["data"]
    ids = [row["donation_id"] for row in records]

    assert ids == [dataset["second"], dataset["first"]]
    assert dataset["other"] not in ids

    assert all(
        row["organization_id"] == dataset["organization"]
        for row in records
    )

    response = client.get(
        DONATIONS,
        headers=headers(dataset["other_owner"]),
    )

    assert response.status_code == 200

    assert [
        row["donation_id"] for row in response.json()["data"]
    ] == [dataset["other"]]


def test_postgres_filter_and_pagination(client, dataset):
    auth = headers(dataset["owner"])

    response = client.get(
        DONATIONS,
        headers=auth,
        params={"status": "draft"},
    )

    assert response.status_code == 200

    assert [
        row["donation_id"] for row in response.json()["data"]
    ] == [dataset["first"]]

    response = client.get(
        DONATIONS,
        headers=auth,
        params={"page": 2, "page_size": 1},
    )

    assert response.status_code == 200

    assert [
        row["donation_id"] for row in response.json()["data"]
    ] == [dataset["first"]]

    assert response.json()["pagination"] == {
        "page": 2,
        "page_size": 1,
        "total_items": 2,
        "total_pages": 2,
    }


def test_postgres_lifecycle_refresh(client, dataset):
    auth = headers(dataset["owner"])
    donation_id = dataset["first"]

    response = client.post(
        f"/api/v1/donations/{donation_id}/publish",
        headers=auth,
    )

    assert response.status_code == 200, response.text
    assert response.json()["data"]["status"] == "available"

    response = client.get(DASHBOARD, headers=auth)
    assert response.status_code == 200

    stats = response.json()["data"]

    assert stats["draft"] == 0
    assert stats["available"] == 2
    assert stats["total"] == 2

    response = client.post(
        f"/api/v1/donations/{donation_id}/cancel",
        headers=auth,
        json={"reason": "MEAL234 automated QA"},
    )

    assert response.status_code == 200, response.text

    response = client.get(DASHBOARD, headers=auth)
    assert response.status_code == 200

    stats = response.json()["data"]

    assert stats["available"] == 1
    assert stats["cancelled"] == 1
    assert stats["total"] == 2

    response = client.get(
        DONATIONS,
        headers=auth,
        params={"status": "cancelled"},
    )

    assert response.status_code == 200

    assert [
        row["donation_id"] for row in response.json()["data"]
    ] == [donation_id]
