from datetime import datetime, timedelta, timezone
from decimal import Decimal
from uuid import uuid4

import pytest

from sqlalchemy import select
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exception_handlers import APIException
from app.db.session import get_engine
from app.db.models.user import User, UserRole, AccountStatus
from app.db.models.organization import (
    Organization,
    OrganizationType,
    VerificationStatus,
)
from app.db.models.donation import Donation, DonationStatus
from app.db.models.status_history import StatusHistory

from app.schemas.donation import DonationUpdate as LifecycleUpdate
from app.schemas.donation_edit_cancel import DonationUpdate

from app.services import donation_lifecycle as lifecycle
from app.services import donation_edit_cancel_service as secondary


@pytest.fixture
def audit_db():
    assert settings.database_url is not None

    url = make_url(
        settings.database_url.get_secret_value()
    )

    assert url.database == "meal_connect_test"
    assert url.host in ("localhost", "127.0.0.1", "::1")

    engine = get_engine()

    try:
        with engine.connect() as connection:
            outer = connection.begin()

            db = Session(
                bind=connection,
                join_transaction_mode="create_savepoint",
            )

            try:
                yield db
            finally:
                db.close()
                outer.rollback()
    finally:
        engine.dispose()


@pytest.fixture(params=["lifecycle", "secondary"])
def services(request):
    if request.param == "lifecycle":
        return (
            lifecycle.update_donation,
            lifecycle.cancel_donation,
            LifecycleUpdate,
        )

    return (
        secondary.edit_donation,
        secondary.cancel_donation,
        DonationUpdate,
    )


@pytest.fixture
def listing(audit_db):
    db = audit_db
    uid = uuid4().hex[:12]
    now = datetime.now(timezone.utc)

    user = User(
        first_name="Audit",
        last_name="Tester",
        email=f"audit_{uid}@example.com",
        password_hash="integration-test-only",
        role=UserRole.business_staff,
        account_status=AccountStatus.active,
    )

    owner = Organization(
        name=f"Audit Restaurant {uid}",
        type=OrganizationType.restaurant,
        contact_email=f"owner_{uid}@example.com",
        address_line="Colombo",
        city="Colombo",
        verification_status=VerificationStatus.approved,
    )

    other = Organization(
        name=f"Other Restaurant {uid}",
        type=OrganizationType.restaurant,
        contact_email=f"other_{uid}@example.com",
        address_line="Colombo",
        city="Colombo",
        verification_status=VerificationStatus.approved,
    )

    db.add_all([user, owner, other])
    db.flush()

    donation = Donation(
        organization_id=owner.organization_id,
        created_by_user_id=user.user_id,
        title="Original Rice Packets",
        category="prepared_meal",
        total_quantity=Decimal("50"),
        allocated_quantity=Decimal("0"),
        quantity_unit="portions",
        available_from=now,
        pickup_deadline=now + timedelta(hours=3),
        pickup_address="Colombo",
        pickup_city="Colombo",
        status=DonationStatus.draft,
        created_at=now - timedelta(days=1),
        updated_at=now - timedelta(hours=1),
    )

    db.add(donation)
    db.flush()

    result = (
        donation.donation_id,
        owner.organization_id,
        other.organization_id,
        user.user_id,
    )

    db.commit()
    return result


def get_history(db, donation_id):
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


def test_persisted_modification_history(
    audit_db, listing, services
):
    db = audit_db
    donation_id, owner_id, _, actor_id = listing
    edit, _, schema = services

    original = db.get(Donation, donation_id)
    previous = original.updated_at
    created_at = original.created_at

    edit(
        db,
        donation_id,
        owner_id,
        schema(title="Updated Rice Packets"),
        changed_by_user_id=actor_id,
    )

    db.expire_all()

    saved = db.get(Donation, donation_id)
    history = get_history(db, donation_id)

    assert saved.title == "Updated Rice Packets"
    assert saved.updated_at > previous
    assert saved.created_at == created_at

    assert len(history) == 1
    assert history[0].changed_by_user_id == actor_id
    assert history[0].changed_at == saved.updated_at
    assert history[0].change_reason == "Listing updated: title"


def test_persisted_noop_has_no_history(
    audit_db, listing, services
):
    db = audit_db
    donation_id, owner_id, _, actor_id = listing
    edit, _, schema = services

    previous = db.get(Donation, donation_id).updated_at

    edit(
        db,
        donation_id,
        owner_id,
        schema(title="Original Rice Packets"),
        changed_by_user_id=actor_id,
    )

    db.expire_all()

    assert db.get(Donation, donation_id).updated_at == previous
    assert get_history(db, donation_id) == []


def test_persisted_edit_and_cancel_history(
    audit_db, listing, services
):
    db = audit_db
    donation_id, owner_id, _, actor_id = listing
    edit, cancel, schema = services

    edit(
        db,
        donation_id,
        owner_id,
        schema(title="Updated Rice Packets"),
        changed_by_user_id=actor_id,
    )

    cancel(
        db,
        donation_id,
        owner_id,
        actor_id,
        "Food unavailable",
    )

    db.expire_all()

    saved = db.get(Donation, donation_id)
    history = get_history(db, donation_id)

    assert saved.status == DonationStatus.cancelled
    assert len(history) == 2

    assert history[0].old_status == "draft"
    assert history[0].new_status == "draft"
    assert history[0].change_reason == "Listing updated: title"

    assert history[1].old_status == "draft"
    assert history[1].new_status == "cancelled"
    assert history[1].changed_by_user_id == actor_id
    assert history[1].change_reason == "Food unavailable"
    assert history[1].changed_at == saved.updated_at

    assert history[1].changed_at >= history[0].changed_at


def test_unauthorized_edit_does_not_persist_history(
    audit_db, listing, services
):
    db = audit_db
    donation_id, _, other_id, actor_id = listing
    edit, _, schema = services

    previous = db.get(Donation, donation_id).updated_at

    with pytest.raises(APIException) as error:
        edit(
            db,
            donation_id,
            other_id,
            schema(title="Unauthorized update"),
            changed_by_user_id=actor_id,
        )

    assert error.value.status_code == 404

    db.expire_all()

    saved = db.get(Donation, donation_id)

    assert saved.title == "Original Rice Packets"
    assert saved.updated_at == previous
    assert get_history(db, donation_id) == []


def test_database_failure_rolls_back_listing_and_audit(
    audit_db, listing, services
):
    db = audit_db
    donation_id, owner_id, _, actor_id = listing
    edit, _, schema = services

    previous = db.get(Donation, donation_id).updated_at

    from sqlalchemy import func
    from sqlalchemy.exc import IntegrityError

    invalid_actor = db.scalar(
        select(func.max(User.user_id))
    ) + 1

    with pytest.raises(IntegrityError):
        edit(
            db,
            donation_id,
            owner_id,
            schema(title="Must not persist"),
            changed_by_user_id=invalid_actor,
        )

    db.expire_all()

    saved = db.get(Donation, donation_id)

    assert saved.title == "Original Rice Packets"
    assert saved.updated_at == previous
    assert get_history(db, donation_id) == []
