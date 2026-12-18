
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from unittest.mock import MagicMock
from uuid import uuid4

import pytest

from sqlalchemy import select
from sqlalchemy.engine import make_url
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exception_handlers import APIException
from app.db.session import get_engine

from app.db.models.user import (
    User,
    UserRole,
    AccountStatus,
)

from app.db.models.organization import (
    Organization,
    OrganizationType,
    VerificationStatus,
)

from app.db.models.donation import Donation, DonationStatus
from app.db.models.status_history import StatusHistory

from app.schemas.donation import DonationCreate

from app.services.donation_service import create_donation

from app.services import donation_lifecycle as lifecycle
from app.services import donation_edit_cancel_service as secondary

from app.services.status_history_service import (
    record_status_change,
)


@pytest.fixture
def db_session():

    assert settings.database_url is not None

    url = make_url(
        settings.database_url.get_secret_value()
    )

    # Never execute these tests against production.
    assert url.database == "meal_connect_test"

    assert url.host in (
        "localhost",
        "127.0.0.1",
        "::1",
    )

    assert url.get_backend_name() == "postgresql"

    engine = get_engine()

    try:
        with engine.connect() as connection:

            transaction = connection.begin()

            db = Session(
                bind=connection,
                join_transaction_mode="create_savepoint",
            )

            try:
                yield db

            finally:
                db.close()
                transaction.rollback()

    finally:
        engine.dispose()


@pytest.fixture
def actor_and_organization(db_session):

    uid = uuid4().hex[:12]

    user = User(
        first_name="History",
        last_name="Tester",
        email=f"history_{uid}@example.com",
        password_hash="test-only",
        role=UserRole.business_staff,
        account_status=AccountStatus.active,
    )

    organization = Organization(
        name=f"History Restaurant {uid}",
        type=OrganizationType.restaurant,
        contact_email=f"restaurant_{uid}@example.com",
        address_line="Main Street",
        city="Colombo",
        verification_status=VerificationStatus.approved,
    )

    db_session.add_all([user, organization])

    db_session.flush()
    db_session.commit()

    return user, organization


def make_donation_data(status="draft"):

    now = datetime.now(timezone.utc)

    return DonationCreate(
        status=status,
        title="Fresh Vegetables",
        category="Vegetables",
        description="Test donation",
        total_quantity=Decimal("25.50"),
        quantity_unit="kg",
        available_from=now,
        pickup_deadline=now + timedelta(hours=3),
        pickup_address="Main Street",
        pickup_city="Colombo",
    )


@pytest.fixture
def donation(db_session, actor_and_organization):

    user, organization = actor_and_organization

    return create_donation(
        db=db_session,
        donation_data=make_donation_data(),
        organization=organization,
        current_user=user,
    )


def get_history(db, donation_id):

    db.expire_all()

    return db.scalars(
        select(StatusHistory)
        .where(
            StatusHistory.entity_type == "donation",
            StatusHistory.entity_id == donation_id,
        )
        .order_by(
            StatusHistory.changed_at,
            StatusHistory.status_history_id,
        )
    ).all()


@pytest.fixture(
    params=[
        lifecycle,
        secondary,
    ]
)
def cancellation_service(request):

    return request.param


# TEST 01
def test_creation_history_is_persisted(
    db_session,
    donation,
    actor_and_organization,
):

    user, _ = actor_and_organization

    history = get_history(
        db_session,
        donation.donation_id,
    )

    assert len(history) == 1

    entry = history[0]

    assert entry.entity_type == "donation"
    assert entry.entity_id == donation.donation_id
    assert entry.old_status is None
    assert entry.new_status == "draft"
    assert entry.changed_by_user_id == user.user_id
    assert entry.changed_at == donation.created_at
    assert entry.change_reason == "Donation created."


# TEST 02
def test_publishing_history_is_persisted(
    db_session,
    donation,
    actor_and_organization,
):

    user, organization = actor_and_organization

    result = lifecycle.publish_donation(
        db_session,
        donation.donation_id,
        organization.organization_id,
        user.user_id,
    )

    history = get_history(
        db_session,
        donation.donation_id,
    )

    assert result.status == DonationStatus.available
    assert len(history) == 2

    entry = history[-1]

    assert entry.old_status == "draft"
    assert entry.new_status == "available"
    assert entry.changed_by_user_id == user.user_id
    assert entry.changed_at == result.updated_at
    assert entry.change_reason == "Donation published."


# TEST 03
def test_cancellation_history_is_persisted(
    db_session,
    donation,
    actor_and_organization,
    cancellation_service,
):

    user, organization = actor_and_organization

    result = cancellation_service.cancel_donation(
        db_session,
        donation.donation_id,
        organization.organization_id,
        user.user_id,
        "Food unavailable",
    )

    history = get_history(
        db_session,
        donation.donation_id,
    )

    assert result.status == DonationStatus.cancelled
    assert len(history) == 2

    entry = history[-1]

    assert entry.old_status == "draft"
    assert entry.new_status == "cancelled"
    assert entry.changed_by_user_id == user.user_id
    assert entry.changed_at == result.updated_at
    assert entry.change_reason == "Food unavailable"


# TEST 04
def test_failed_publish_creates_no_history(
    db_session,
    donation,
    actor_and_organization,
):

    user, organization = actor_and_organization

    lifecycle.publish_donation(
        db_session,
        donation.donation_id,
        organization.organization_id,
        user.user_id,
    )

    with pytest.raises(APIException) as error:

        lifecycle.publish_donation(
            db_session,
            donation.donation_id,
            organization.organization_id,
            user.user_id,
        )

    assert error.value.status_code == 409

    history = get_history(
        db_session,
        donation.donation_id,
    )

    assert len(history) == 2


# TEST 05
def test_repeated_cancellation_creates_no_duplicate_history(
    db_session,
    donation,
    actor_and_organization,
    cancellation_service,
):

    user, organization = actor_and_organization

    args = (
        db_session,
        donation.donation_id,
        organization.organization_id,
        user.user_id,
        "Food unavailable",
    )

    cancellation_service.cancel_donation(*args)

    if cancellation_service is secondary:

        with pytest.raises(APIException) as error:
            cancellation_service.cancel_donation(*args)

        assert error.value.status_code == 409

    else:
        result = cancellation_service.cancel_donation(*args)

        assert result.status == DonationStatus.cancelled

    history = get_history(
        db_session,
        donation.donation_id,
    )

    assert len(history) == 2

    cancellation_entries = [
        item
        for item in history
        if item.new_status == "cancelled"
    ]

    assert len(cancellation_entries) == 1


# TEST 06
def test_publish_rolls_back_when_history_insert_fails(
    db_session,
    donation,
    actor_and_organization,
):

    _, organization = actor_and_organization

    donation_id = donation.donation_id
    original_timestamp = donation.updated_at

    # Test fixture creates positive identity IDs.
    # Confirm that the invalid actor does not exist.
    invalid_actor_id = -1

    assert db_session.get(
        User,
        invalid_actor_id,
    ) is None

    with pytest.raises(IntegrityError):

        lifecycle.publish_donation(
            db_session,
            donation_id,
            organization.organization_id,
            invalid_actor_id,
        )

    db_session.expire_all()

    saved = db_session.get(
        Donation,
        donation_id,
    )

    assert saved.status == DonationStatus.draft
    assert saved.updated_at == original_timestamp

    history = get_history(
        db_session,
        donation_id,
    )

    assert len(history) == 1


# TEST 07
def test_cancel_rolls_back_when_history_insert_fails(
    db_session,
    donation,
    actor_and_organization,
    cancellation_service,
):

    _, organization = actor_and_organization

    donation_id = donation.donation_id
    original_timestamp = donation.updated_at

    invalid_actor_id = -1

    assert db_session.get(
        User,
        invalid_actor_id,
    ) is None

    with pytest.raises(IntegrityError):

        cancellation_service.cancel_donation(
            db_session,
            donation_id,
            organization.organization_id,
            invalid_actor_id,
            "Rollback test",
        )

    db_session.expire_all()

    saved = db_session.get(
        Donation,
        donation_id,
    )

    assert saved.status == DonationStatus.draft
    assert saved.updated_at == original_timestamp

    history = get_history(
        db_session,
        donation_id,
    )

    assert len(history) == 1


# TEST 08
def test_unauthorized_publish_creates_no_history(
    db_session,
    donation,
    actor_and_organization,
):

    user, _ = actor_and_organization

    donation_id = donation.donation_id

    with pytest.raises(APIException) as error:

        lifecycle.publish_donation(
            db_session,
            donation_id,
            -1,
            user.user_id,
        )

    assert error.value.status_code == 404

    history = get_history(
        db_session,
        donation_id,
    )

    assert len(history) == 1


# TEST 09
def test_naive_timestamp_is_rejected():

    db = MagicMock()

    with pytest.raises(
        ValueError,
        match="timezone-aware",
    ):

        record_status_change(
            db,
            entity_type="donation",
            entity_id=1,
            old_status="draft",
            new_status="available",
            changed_by_user_id=1,
            changed_at=datetime(2026, 12, 12, 10, 0),
        )

    db.add.assert_not_called()


# TEST 10
def test_timestamp_is_normalized_to_utc():

    db = MagicMock()

    sri_lanka_timezone = timezone(
        timedelta(hours=5, minutes=30)
    )

    original = datetime(
        2026,
        12,
        12,
        10,
        0,
        tzinfo=sri_lanka_timezone,
    )

    history = record_status_change(
        db,
        entity_type="donation",
        entity_id=1,
        old_status="draft",
        new_status="available",
        changed_by_user_id=1,
        changed_at=original,
    )

    assert history.changed_at.utcoffset() == timedelta(0)
    assert history.changed_at.hour == 4
    assert history.changed_at.minute == 30

    db.add.assert_called_once_with(history)
    db.commit.assert_not_called()


# TEST 11
def test_creation_rolls_back_when_history_fails(
    db_session,
    actor_and_organization,
    monkeypatch,
):

    from app.services import donation_service

    user, organization = actor_and_organization

    unique_title = f"Rollback test {uuid4().hex}"

    data = make_donation_data().model_copy(
        update={"title": unique_title}
    )

    original_record = donation_service.record_status_change

    def fail_history(db, **kwargs):

        kwargs["changed_by_user_id"] = -1

        assert db.get(User, -1) is None

        return original_record(db, **kwargs)

    monkeypatch.setattr(
        donation_service,
        "record_status_change",
        fail_history,
    )

    with pytest.raises(IntegrityError):

        donation_service.create_donation(
            db_session,
            data,
            organization,
            user,
        )

    saved = db_session.scalar(
        select(Donation)
        .where(Donation.title == unique_title)
    )

    assert saved is None


@pytest.fixture(params=["donation", "donation_request", "pickup"])
def history_access(
    db_session, actor_and_organization, donation, monkeypatch, request,
):
    from types import SimpleNamespace

    entity_type = request.param
    from fastapi.testclient import TestClient
    from pydantic import SecretStr

    from app.core.security import create_access_token
    from app.db.models.donation_request import DonationRequest
    from app.db.models.organization import (
        MemberStatus,
        MembershipRole,
        OrganizationMembership,
    )
    from app.db.models.pickup import Pickup
    from app.db.session import get_db
    from app.main import app

    owner, owner_org = actor_and_organization

    def add_user(role):
        user = User(
            first_name="History",
            last_name="QA",
            email=f"history-{uuid4().hex}@example.com",
            password_hash="fixture-only",
            role=role,
            account_status=AccountStatus.active,
        )
        db_session.add(user)
        db_session.flush()
        return user

    def add_org(user, kind):
        organization = Organization(
            name=f"History QA {uuid4().hex}",
            type=kind,
            contact_email=user.email,
            address_line="QA Road",
            city="Colombo",
            verification_status=VerificationStatus.approved,
        )
        db_session.add(organization)
        db_session.flush()
        return organization

    admin = add_user(UserRole.admin)
    outsider = add_user(UserRole.business_staff)
    other_org = add_org(outsider, OrganizationType.restaurant)
    ngo = add_user(UserRole.ngo_staff)
    ngo_org = add_org(ngo, OrganizationType.ngo)
    unrelated_ngo = add_user(UserRole.ngo_staff)
    unrelated_org = add_org(unrelated_ngo, OrganizationType.ngo)

    memberships = {}
    for user, organization in (
        (owner, owner_org), (outsider, other_org), (ngo, ngo_org),
        (unrelated_ngo, unrelated_org),
    ):
        membership = OrganizationMembership(
            user_id=user.user_id,
            organization_id=organization.organization_id,
            membership_role=MembershipRole.owner,
            member_status=MemberStatus.active,
        )
        db_session.add(membership)
        memberships[user.user_id] = membership

    # Give the NGO a related request for every entity, including donation.
    # Its relationship does not grant access to donation-level history.
    request = DonationRequest(
        donation_id=donation.donation_id,
        ngo_organization_id=ngo_org.organization_id,
        requested_by_user_id=ngo.user_id,
        requested_quantity=Decimal("2.00"),
    )
    db_session.add(request)
    db_session.flush()
    entity_id = donation.donation_id
    if entity_type == "donation_request":
        entity_id = request.request_id
    elif entity_type == "pickup":
        pickup = Pickup(request_id=request.request_id)
        db_session.add(pickup)
        db_session.flush()
        entity_id = pickup.pickup_id

    status = {
        "donation": "available",
        "donation_request": "pending",
        "pickup": "assigned",
    }
    entry = record_status_change(
        db_session,
        entity_type=entity_type,
        entity_id=entity_id,
        old_status="draft" if entity_type == "donation" else None,
        new_status=status[entity_type],
        changed_by_user_id=owner.user_id,
        changed_at=datetime.now(timezone.utc) + timedelta(seconds=1),
        reason="private history reason",
    )
    db_session.flush()

    def override_db():
        yield db_session

    monkeypatch.setattr(
        settings, "secret_key", SecretStr("meal138-local-test-key-only-1234567890"),
    )
    monkeypatch.setitem(app.dependency_overrides, get_db, override_db)

    def bearer(user):
        return {"Authorization": f"Bearer {create_access_token(user.user_id)}"}

    url = f"/api/v1/status-history/{entity_type}/{entity_id}"
    with TestClient(app) as client:
        yield SimpleNamespace(
            client=client, bearer=bearer, url=url, entity_type=entity_type,
            admin=admin, owner=owner, ngo=ngo, outsider=outsider,
            unrelated_ngo=unrelated_ngo, memberships=memberships,
            owner_org=owner_org, ngo_org=ngo_org, db=db_session,
            entry=entry, expected_status=status[entity_type],
        )


def test_status_history_access(history_access):
    context = history_access
    client, bearer, url = context.client, context.bearer, context.url
    entity_type, entry = context.entity_type, context.entry
    admin, owner, ngo, outsider = context.admin, context.owner, context.ngo, context.outsider

    for authorized_user in (admin, owner):
        response = client.get(
            url, headers=bearer(authorized_user), params={"page_size": 1},
        )
        assert response.status_code == 200, response.text
        data = response.json()["data"]
        assert len(data) == 1
        assert data[0]["status_history_id"] == entry.status_history_id
        assert data[0]["new_status"] == context.expected_status
        assert set(data[0]) == {
            "status_history_id", "old_status", "new_status", "changed_at",
        }

    ngo_result = client.get(url, headers=bearer(ngo))
    assert ngo_result.status_code == (404 if entity_type == "donation" else 200)

    denied = client.get(url, headers=bearer(outsider))
    missing = client.get(
        f"/api/v1/status-history/{entity_type}/{2**63 - 1}",
        headers=bearer(outsider),
    )
    assert denied.status_code == missing.status_code == 404
    assert denied.json() == missing.json()
    assert client.get(url).status_code == 401

    if entity_type == "donation":
        second = client.get(
            url, headers=bearer(owner), params={"page": 2, "page_size": 1},
        )
        assert second.status_code == 200
        assert second.json()["pagination"]["total_items"] == 2
        assert second.json()["data"][0]["new_status"] == "draft"


@pytest.mark.parametrize("party", ["admin", "owner", "ngo"])
def test_status_history_denies_suspended_accounts(history_access, party):
    context = history_access
    user = getattr(context, party)
    headers = context.bearer(user)
    user.account_status = AccountStatus.suspended
    context.db.flush()

    response = context.client.get(context.url, headers=headers)
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "FORBIDDEN"


@pytest.mark.parametrize("party", ["owner", "ngo"])
@pytest.mark.parametrize("member_status", ["removed", "invited"])
def test_status_history_denies_inactive_memberships(history_access, party, member_status):
    context = history_access
    user = getattr(context, party)
    headers = context.bearer(user)
    context.memberships[user.user_id].member_status = member_status
    context.db.flush()

    response = context.client.get(context.url, headers=headers)
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "FORBIDDEN"


@pytest.mark.parametrize("party", ["owner", "ngo"])
def test_status_history_denies_suspended_organizations(history_access, party):
    context = history_access
    user = getattr(context, party)
    organization = context.owner_org if party == "owner" else context.ngo_org
    headers = context.bearer(user)
    organization.verification_status = VerificationStatus.suspended
    context.db.flush()

    response = context.client.get(context.url, headers=headers)
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "FORBIDDEN"


def test_status_history_hides_resources_from_unrelated_ngo(history_access):
    context = history_access
    headers = context.bearer(context.unrelated_ngo)
    denied = context.client.get(context.url, headers=headers)
    missing = context.client.get(
        f"/api/v1/status-history/{context.entity_type}/{2**63 - 1}",
        headers=headers,
    )
    assert denied.status_code == missing.status_code == 404
    assert denied.json() == missing.json()
    assert denied.json()["error"]["code"] == "NOT_FOUND"


@pytest.mark.parametrize(
    "path_override, params, invalid_field",
    [
        ("unknown/1", {}, "entity_type"),
        ("donation/0", {}, "entity_id"),
        ("donation/-1", {}, "entity_id"),
        ("donation/not-an-id", {}, "entity_id"),
        (f"donation/{2**63}", {}, "entity_id"),
        (None, {"page": 0}, "page"),
        (None, {"page": -1}, "page"),
        (None, {"page": "invalid"}, "page"),
        (None, {"page": 2**31}, "page"),
        (None, {"page_size": 0}, "page_size"),
        (None, {"page_size": 101}, "page_size"),
        (None, {"page_size": "invalid"}, "page_size"),
    ],
)
def test_status_history_invalid_parameters(history_access, path_override, params, invalid_field):
    context = history_access
    url = context.url if path_override is None else f"/api/v1/status-history/{path_override}"
    response = context.client.get(url, headers=context.bearer(context.admin), params=params)
    assert response.status_code == 422, response.text
    error = response.json()["error"]
    assert error["code"] == "VALIDATION_ERROR"
    assert any(field["field"] == invalid_field for field in error["fields"])


def test_status_history_empty_page_preserves_totals(history_access):
    context = history_access
    headers = context.bearer(context.owner)
    first = context.client.get(context.url, headers=headers).json()
    assert first["pagination"]["total_items"] == (2 if context.entity_type == "donation" else 1)

    response = context.client.get(
        context.url, headers=headers, params={"page": 2**31 - 1, "page_size": 100},
    )
    assert response.status_code == 200
    assert response.json() == {
        "data": [],
        "pagination": {
            "page": 2**31 - 1,
            "page_size": 100,
            "total_items": first["pagination"]["total_items"],
            "total_pages": 1,
        },
    }


def test_status_history_router_preserves_develop_endpoints():
    from app.main import app

    paths = app.openapi()["paths"]
    expected = {
        "/api/v1/status-history/{entity_type}/{entity_id}": "get",
        "/api/v1/restaurant/dashboard": "get",
        "/api/v1/restaurant/donations": "get",
        "/api/v1/donations/{donation_id}/requests": "get",
        "/api/v1/requests/{request_id}/approve": "post",
        "/api/v1/requests/{request_id}/reject": "post",
    }
    for path, method in expected.items():
        assert method in paths[path], f"Missing {method.upper()} {path}"
