
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from uuid import uuid4

import pytest
from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_organization
from app.api.meal11_permissions import (
    get_approved_restaurant_pickup_request,
    get_collected_ngo_request,
)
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
    OrganizationMembership,
    VerificationStatus,
    MembershipRole,
    MemberStatus,
)
from app.db.models.donation import (
    Donation,
    DonationStatus,
)
from app.db.models.donation_request import (
    DonationRequest,
    RequestStatus,
)
from app.db.models.pickup import Pickup, PickupStatus


@pytest.fixture
def postgres_db():
    assert settings.database_url is not None

    url = make_url(
        settings.database_url.get_secret_value()
    )

    assert url.database == "meal_connect_test"
    assert url.get_backend_name() == "postgresql"

    engine = get_engine()

    try:
        with engine.connect() as connection:
            assert connection.execute(
                text("SELECT current_database()")
            ).scalar_one() == "meal_connect_test"

            assert connection.execute(
                text("SELECT version_num FROM alembic_version")
            ).scalar_one() == "57cacefc56a2"

            connection.rollback()

            transaction = connection.begin()

            db = Session(
                bind=connection,
                join_transaction_mode="create_savepoint",
            )

            try:
                yield db
            finally:
                db.close()

                if transaction.is_active:
                    transaction.rollback()
    finally:
        engine.dispose()


def create_account(db, role, organization_type):
    unique_id = uuid4().hex

    user = User(
        first_name="MEAL217",
        last_name="QA",
        email=f"meal217_{unique_id}@example.com",
        password_hash="integration-test-only",
        role=role,
        account_status=AccountStatus.active,
    )

    organization = Organization(
        name=f"MEAL217 QA {unique_id}",
        type=organization_type,
        contact_email=f"org_{unique_id}@example.com",
        address_line="Colombo",
        city="Colombo",
        verification_status=VerificationStatus.approved,
        submitted_at=datetime.now(timezone.utc),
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

    return user, organization


@pytest.fixture
def pickup_data(postgres_db):
    db = postgres_db
    now = datetime.now(timezone.utc)

    restaurant_user, restaurant = create_account(
        db,
        UserRole.business_staff,
        OrganizationType.restaurant,
    )

    other_restaurant_user, _ = create_account(
        db,
        UserRole.business_staff,
        OrganizationType.restaurant,
    )

    ngo_user, ngo = create_account(
        db,
        UserRole.ngo_staff,
        OrganizationType.ngo,
    )

    other_ngo_user, _ = create_account(
        db,
        UserRole.ngo_staff,
        OrganizationType.ngo,
    )

    donation = Donation(
        organization_id=restaurant.organization_id,
        created_by_user_id=restaurant_user.user_id,
        title="MEAL217 QA Food Donation",
        category="prepared_meal",
        total_quantity=Decimal("50"),
        allocated_quantity=Decimal("20"),
        quantity_unit="portions",
        available_from=now - timedelta(hours=1),
        pickup_deadline=now + timedelta(hours=2),
        pickup_address="Colombo",
        pickup_city="Colombo",
        status=DonationStatus.partially_allocated,
    )

    db.add(donation)
    db.flush()

    request = DonationRequest(
        donation_id=donation.donation_id,
        ngo_organization_id=ngo.organization_id,
        requested_by_user_id=ngo_user.user_id,
        requested_quantity=Decimal("20"),
        status=RequestStatus.approved,
        reviewed_by_user_id=restaurant_user.user_id,
        reviewed_at=now - timedelta(minutes=20),
    )

    db.add(request)
    db.flush()

    # Deliberately use a distinct pickup identifier.
    pickup = Pickup(
        pickup_id=900000000000 + uuid4().int % 1000000000,
        request_id=request.request_id,
        status=PickupStatus.picked_up,
        pin_verified_at=now - timedelta(minutes=10),
        handover_confirmed_at=now,
        handover_confirmed_by_user_id=restaurant_user.user_id,
        picked_up_at=now,
    )

    db.add(pickup)
    db.flush()

    data = {
        "pickup_id": pickup.pickup_id,
        "request_id": request.request_id,
        "restaurant_user": restaurant_user,
        "other_restaurant_user": other_restaurant_user,
        "ngo_user": ngo_user,
        "other_ngo_user": other_ngo_user,
    }

    db.expire_all()

    return data


def current_org(db, data, user_key):
    return get_current_organization(
        current_user=data[user_key],
        db=db,
    )


def test_postgres_owning_restaurant_allowed(
    postgres_db,
    pickup_data,
):
    db = postgres_db
    data = pickup_data

    organization = current_org(
        db, data, "restaurant_user"
    )

    result = get_approved_restaurant_pickup_request(
        data["pickup_id"],
        organization,
        db,
    )

    assert result.request_id == data["request_id"]
    assert data["pickup_id"] != data["request_id"]


def test_postgres_other_restaurant_denied(
    postgres_db,
    pickup_data,
):
    db = postgres_db
    data = pickup_data

    organization = current_org(
        db, data, "other_restaurant_user"
    )

    with pytest.raises(APIException) as exc:
        get_approved_restaurant_pickup_request(
            data["pickup_id"],
            organization,
            db,
        )

    assert exc.value.status_code == 404
    assert exc.value.code == "NOT_FOUND"


def test_postgres_owning_ngo_allowed(
    postgres_db,
    pickup_data,
):
    db = postgres_db
    data = pickup_data

    organization = current_org(
        db, data, "ngo_user"
    )

    result = get_collected_ngo_request(
        data["pickup_id"],
        organization,
        db,
    )

    assert result.request_id == data["request_id"]


def test_postgres_other_ngo_denied(
    postgres_db,
    pickup_data,
):
    db = postgres_db
    data = pickup_data

    organization = current_org(
        db, data, "other_ngo_user"
    )

    with pytest.raises(APIException) as exc:
        get_collected_ngo_request(
            data["pickup_id"],
            organization,
            db,
        )

    assert exc.value.status_code == 404
    assert exc.value.code == "NOT_FOUND"


@pytest.mark.parametrize(
    "field,value",
    [
        ("status", PickupStatus.scheduled),
        ("status", PickupStatus.cancelled),
        ("status", PickupStatus.delivered),
        ("pin_verified_at", None),
        ("handover_confirmed_at", None),
        ("handover_confirmed_by_user_id", None),
    ],
)
def test_postgres_invalid_distribution_returns_409(
    postgres_db,
    pickup_data,
    field,
    value,
):
    db = postgres_db
    data = pickup_data

    pickup = db.get(Pickup, data["pickup_id"])

    setattr(pickup, field, value)
    db.flush()
    db.expire_all()

    organization = current_org(
        db, data, "ngo_user"
    )

    with pytest.raises(HTTPException) as exc:
        get_collected_ngo_request(
            data["pickup_id"],
            organization,
            db,
        )

    assert exc.value.status_code == 409
    assert exc.value.detail == "INVALID_STATE_TRANSITION"


def test_postgres_missing_pickup_returns_404(
    postgres_db,
    pickup_data,
):
    db = postgres_db

    organization = current_org(
        db, pickup_data, "ngo_user"
    )

    with pytest.raises(APIException) as exc:
        get_collected_ngo_request(
            -1,
            organization,
            db,
        )

    assert exc.value.status_code == 404
    assert exc.value.code == "NOT_FOUND"


def test_postgres_business_cannot_distribute(
    postgres_db,
    pickup_data,
):
    db = postgres_db

    organization = current_org(
        db, pickup_data, "restaurant_user"
    )

    with pytest.raises(APIException) as exc:
        get_collected_ngo_request(
            pickup_data["pickup_id"],
            organization,
            db,
        )

    assert exc.value.status_code == 403
    assert exc.value.code == "FORBIDDEN"


def test_postgres_ngo_cannot_verify_pickup(
    postgres_db,
    pickup_data,
):
    db = postgres_db

    organization = current_org(
        db, pickup_data, "ngo_user"
    )

    with pytest.raises(APIException) as exc:
        get_approved_restaurant_pickup_request(
            pickup_data["pickup_id"],
            organization,
            db,
        )

    assert exc.value.status_code == 403
    assert exc.value.code == "FORBIDDEN"


def test_postgres_ownership_checked_before_state(
    postgres_db,
    pickup_data,
):
    db = postgres_db
    data = pickup_data

    pickup = db.get(Pickup, data["pickup_id"])
    pickup.status = PickupStatus.scheduled
    db.flush()
    db.expire_all()

    organization = current_org(
        db, data, "other_ngo_user"
    )

    with pytest.raises(APIException) as exc:
        get_collected_ngo_request(
            data["pickup_id"],
            organization,
            db,
        )

    assert exc.value.status_code == 404
    assert exc.value.code == "NOT_FOUND"
