from datetime import datetime, timedelta, timezone
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import Mock

import pytest

from app.db.models.donation import DonationStatus
from app.services.donation_owner_actions import (
    get_donation_owner_actions,
)


@pytest.fixture
def db():
    session = Mock()
    session.scalar.return_value = None
    return session


@pytest.fixture
def donation():
    return SimpleNamespace(
        donation_id=1,
        organization_id=10,
        status=DonationStatus.available,
        allocated_quantity=Decimal("0"),
        pickup_deadline=(
            datetime.now(timezone.utc)
            + timedelta(hours=2)
        ),
    )


def test_owner_can_edit_and_cancel(db, donation):
    result = get_donation_owner_actions(
        db, donation, 10
    )

    assert result == {
        "can_edit": True,
        "can_cancel": True,
    }


def test_other_organization_cannot_manage(db, donation):
    result = get_donation_owner_actions(
        db, donation, 20
    )

    assert result == {
        "can_edit": False,
        "can_cancel": False,
    }

    db.scalar.assert_not_called()


def test_draft_donation_can_be_managed(db, donation):
    donation.status = DonationStatus.draft

    result = get_donation_owner_actions(
        db, donation, 10
    )

    assert result == {
        "can_edit": True,
        "can_cancel": True,
    }


def test_cancelled_donation_has_no_actions(db, donation):
    donation.status = DonationStatus.cancelled

    result = get_donation_owner_actions(
        db, donation, 10
    )

    assert result == {
        "can_edit": False,
        "can_cancel": False,
    }


def test_expired_donation_has_no_actions(db, donation):
    donation.pickup_deadline = (
        datetime.now(timezone.utc)
        - timedelta(minutes=1)
    )

    result = get_donation_owner_actions(
        db, donation, 10
    )

    assert result == {
        "can_edit": False,
        "can_cancel": False,
    }


def test_allocated_donation_cannot_be_cancelled(
    db, donation
):
    donation.allocated_quantity = Decimal("5")

    result = get_donation_owner_actions(
        db, donation, 10
    )

    assert result == {
        "can_edit": True,
        "can_cancel": False,
    }


def test_active_request_prevents_cancellation(
    db, donation
):
    db.scalar.side_effect = [101, None]

    result = get_donation_owner_actions(
        db, donation, 10
    )

    assert result == {
        "can_edit": True,
        "can_cancel": False,
    }


def test_existing_pickup_prevents_cancellation(
    db, donation
):
    db.scalar.side_effect = [None, 201]

    result = get_donation_owner_actions(
        db, donation, 10
    )

    assert result == {
        "can_edit": True,
        "can_cancel": False,
    }


def test_invalid_deadline_timezone_denies_actions(
    db, donation
):
    donation.pickup_deadline = datetime.now()

    result = get_donation_owner_actions(
        db, donation, 10
    )

    assert result == {
        "can_edit": False,
        "can_cancel": False,
    }


@pytest.mark.parametrize(
    "status",
    [
        status
        for status in DonationStatus
        if status not in (
            DonationStatus.draft,
            DonationStatus.available,
        )
    ],
)
def test_non_manageable_status_denies_actions(
    db, donation, status
):
    donation.status = status

    result = get_donation_owner_actions(
        db, donation, 10
    )

    assert result == {
        "can_edit": False,
        "can_cancel": False,
    }
