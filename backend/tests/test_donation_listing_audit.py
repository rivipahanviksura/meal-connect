from datetime import datetime, timedelta, timezone
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest

from app.core.exception_handlers import APIException
from app.db.models.donation import DonationStatus
from app.db.models.status_history import StatusHistory
from app.schemas.donation import DonationUpdate as LifecycleUpdate
from app.schemas.donation_edit_cancel import DonationUpdate
from app.services import donation_lifecycle as lifecycle
from app.services import donation_edit_cancel_service as secondary


def make_donation():
    now = datetime.now(timezone.utc)

    return SimpleNamespace(
        donation_id=7,
        organization_id=10,
        created_by_user_id=1,
        title="Rice packets",
        category="prepared_meal",
        description=None,
        total_quantity=Decimal("50"),
        allocated_quantity=Decimal("0"),
        quantity_unit="portions",
        allergen_info=None,
        storage_instructions=None,
        prepared_at=None,
        available_from=now,
        pickup_deadline=now + timedelta(hours=3),
        pickup_address="Colombo",
        pickup_city="Colombo",
        status=DonationStatus.draft,
        created_at=now - timedelta(days=1),
        updated_at=now - timedelta(hours=1),
    )


@pytest.fixture(params=["lifecycle", "secondary"])
def service(request):
    if request.param == "lifecycle":
        return lifecycle.update_donation, LifecycleUpdate

    return secondary.edit_donation, DonationUpdate


@pytest.fixture(params=["lifecycle", "secondary"])
def cancel_service(request):
    if request.param == "lifecycle":
        return lifecycle.cancel_donation

    return secondary.cancel_donation


def test_edit_updates_timestamp(service):
    edit, schema = service
    item = make_donation()
    previous = item.updated_at

    db = MagicMock()
    db.scalar.return_value = item

    result = edit(
        db, 7, 10, schema(title="Updated"),
        changed_by_user_id=5,
    )

    assert result.updated_at > previous
    assert result.updated_at.utcoffset() == timedelta(0)


def test_edit_records_actor(service):
    edit, schema = service
    db = MagicMock()
    db.scalar.return_value = make_donation()

    edit(
        db, 7, 10, schema(title="Updated"),
        changed_by_user_id=5,
    )

    history = db.add.call_args.args[0]

    assert isinstance(history, StatusHistory)
    assert history.entity_type == "donation"
    assert history.entity_id == 7
    assert history.changed_by_user_id == 5
    assert history.old_status == "draft"
    assert history.new_status == "draft"


def test_edit_records_changed_fields(service):
    edit, schema = service
    db = MagicMock()
    db.scalar.return_value = make_donation()

    result = edit(
        db, 7, 10,
        schema(title="Updated", description="New details"),
        changed_by_user_id=5,
    )

    history = db.add.call_args.args[0]

    assert history.change_reason == (
        "Listing updated: description, title"
    )
    assert history.changed_at == result.updated_at
    db.commit.assert_called_once()


def test_creation_timestamp_preserved(service):
    edit, schema = service
    item = make_donation()
    original = item.created_at

    db = MagicMock()
    db.scalar.return_value = item

    result = edit(
        db, 7, 10, schema(title="Updated"),
        changed_by_user_id=5,
    )

    assert result.created_at == original


def test_noop_preserves_timestamp(service):
    edit, schema = service
    item = make_donation()
    previous = item.updated_at

    db = MagicMock()
    db.scalar.return_value = item

    result = edit(
        db, 7, 10, schema(title=item.title),
        changed_by_user_id=5,
    )

    assert result.updated_at == previous


def test_noop_creates_no_history(service):
    edit, schema = service
    item = make_donation()

    db = MagicMock()
    db.scalar.return_value = item

    edit(
        db, 7, 10, schema(title=item.title),
        changed_by_user_id=5,
    )

    db.add.assert_not_called()


def test_cancel_records_reason_and_actor(cancel_service):
    db = MagicMock()
    item = make_donation()
    db.scalar.side_effect = [item, None, None]

    result = cancel_service(
        db, 7, 10, 5, "Food unavailable"
    )

    history = db.add.call_args.args[0]

    assert result.status == DonationStatus.cancelled
    assert history.old_status == "draft"
    assert history.new_status == "cancelled"
    assert history.changed_by_user_id == 5
    assert history.change_reason == "Food unavailable"
    db.commit.assert_called_once()


def test_cancel_timestamp_consistency(cancel_service):
    db = MagicMock()
    item = make_donation()
    previous = item.updated_at
    db.scalar.side_effect = [item, None, None]

    result = cancel_service(
        db, 7, 10, 5, "Food unavailable"
    )

    history = db.add.call_args.args[0]

    assert result.updated_at > previous
    assert history.changed_at == result.updated_at
    assert history.changed_at.utcoffset() == timedelta(0)


def test_unauthorized_edit_creates_no_history(service):
    edit, schema = service
    db = MagicMock()
    db.scalar.return_value = None

    with pytest.raises(APIException) as error:
        edit(
            db, 7, 999, schema(title="Unauthorized"),
            changed_by_user_id=5,
        )

    assert error.value.status_code == 404
    db.add.assert_not_called()
    db.commit.assert_not_called()
    db.rollback.assert_called_once()


def test_edit_commit_failure_rolls_back(service):
    edit, schema = service
    db = MagicMock()
    db.scalar.return_value = make_donation()
    db.commit.side_effect = RuntimeError("Database failure")

    with pytest.raises(RuntimeError, match="Database failure"):
        edit(
            db, 7, 10, schema(title="Updated"),
            changed_by_user_id=5,
        )

    db.add.assert_called_once()
    db.rollback.assert_called_once()
