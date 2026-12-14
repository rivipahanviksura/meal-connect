
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from fastapi import HTTPException

from app.api.meal11_permissions import (
    get_approved_restaurant_pickup_request,
    get_collected_ngo_request,
)
from app.core.exception_handlers import APIException
from app.db.models.organization import OrganizationType
from app.db.models.donation_request import RequestStatus
from app.db.models.pickup import Pickup, PickupStatus


PICKUP_ID = 100
REQUEST_ID = 25
ORGANIZATION_ID = 5


def make_organization(
    organization_type=OrganizationType.ngo,
):
    return SimpleNamespace(
        organization_id=ORGANIZATION_ID,
        type=organization_type,
    )


def make_pickup(**changes):
    now = datetime.now(timezone.utc)

    values = {
        "pickup_id": PICKUP_ID,
        "request_id": REQUEST_ID,
        "status": PickupStatus.picked_up,
        "pin_verified_at": now,
        "handover_confirmed_at": now,
        "handover_confirmed_by_user_id": 10,
    }

    values.update(changes)

    return SimpleNamespace(**values)


def make_request(status=RequestStatus.approved):
    return SimpleNamespace(
        request_id=REQUEST_ID,
        status=status,
        ngo_organization_id=ORGANIZATION_ID,
    )


def make_db(pickup, donation_request):
    db = MagicMock()
    db.get.return_value = pickup
    db.scalar.return_value = donation_request
    return db


@pytest.mark.parametrize(
    "organization_type",
    [
        OrganizationType.restaurant,
        OrganizationType.bakery,
    ],
)
def test_approved_restaurant_pickup_allowed(
    organization_type,
):
    organization = make_organization(
        organization_type
    )
    pickup = make_pickup()
    request = make_request()
    db = make_db(pickup, request)

    result = get_approved_restaurant_pickup_request(
        PICKUP_ID,
        organization,
        db,
    )

    assert result is request

    db.get.assert_called_once_with(
        Pickup,
        PICKUP_ID,
    )

    query = db.scalar.call_args.args[0]
    parameters = query.compile().params

    assert REQUEST_ID in parameters.values()
    assert ORGANIZATION_ID in parameters.values()
    assert PICKUP_ID not in parameters.values()


@pytest.mark.parametrize(
    "request_status",
    [
        RequestStatus.pending,
        RequestStatus.rejected,
        RequestStatus.cancelled,
        RequestStatus.fulfilled,
    ],
)
def test_unapproved_restaurant_request_blocked(
    request_status,
):
    organization = make_organization(
        OrganizationType.restaurant
    )

    db = make_db(
        make_pickup(),
        make_request(request_status),
    )

    with pytest.raises(APIException) as exc:
        get_approved_restaurant_pickup_request(
            PICKUP_ID,
            organization,
            db,
        )

    assert exc.value.status_code == 403
    assert exc.value.code == "FORBIDDEN"


def test_ngo_cannot_verify_restaurant_pickup():
    organization = make_organization()
    db = make_db(make_pickup(), make_request())

    with pytest.raises(APIException) as exc:
        get_approved_restaurant_pickup_request(
            PICKUP_ID,
            organization,
            db,
        )

    assert exc.value.status_code == 403

    db.get.assert_not_called()
    db.scalar.assert_not_called()


def test_missing_restaurant_pickup_returns_404():
    organization = make_organization(
        OrganizationType.restaurant
    )
    db = make_db(None, None)

    with pytest.raises(APIException) as exc:
        get_approved_restaurant_pickup_request(
            PICKUP_ID,
            organization,
            db,
        )

    assert exc.value.status_code == 404
    assert exc.value.code == "NOT_FOUND"

    db.scalar.assert_not_called()


def test_other_restaurant_pickup_returns_404():
    organization = make_organization(
        OrganizationType.restaurant
    )
    db = make_db(make_pickup(), None)

    with pytest.raises(APIException) as exc:
        get_approved_restaurant_pickup_request(
            PICKUP_ID,
            organization,
            db,
        )

    assert exc.value.status_code == 404
    assert exc.value.code == "NOT_FOUND"
    assert exc.value.message == "Pickup not found."

    query = db.scalar.call_args.args[0]
    parameters = query.compile().params

    assert REQUEST_ID in parameters.values()
    assert ORGANIZATION_ID in parameters.values()


def test_confirmed_ngo_distribution_allowed():
    organization = make_organization()
    request = make_request()
    db = make_db(make_pickup(), request)

    result = get_collected_ngo_request(
        PICKUP_ID,
        organization,
        db,
    )

    assert result is request

    db.get.assert_called_once_with(
        Pickup,
        PICKUP_ID,
    )

    query = db.scalar.call_args.args[0]
    parameters = query.compile().params

    assert REQUEST_ID in parameters.values()
    assert ORGANIZATION_ID in parameters.values()
    assert PICKUP_ID not in parameters.values()


@pytest.mark.parametrize(
    "pickup_status",
    [
        PickupStatus.assigned,
        PickupStatus.scheduled,
        PickupStatus.failed,
        PickupStatus.cancelled,
        PickupStatus.delivered,
    ],
)
def test_invalid_distribution_state_returns_409(
    pickup_status,
):
    organization = make_organization()

    db = make_db(
        make_pickup(status=pickup_status),
        make_request(),
    )

    with pytest.raises(HTTPException) as exc:
        get_collected_ngo_request(
            PICKUP_ID,
            organization,
            db,
        )

    assert exc.value.status_code == 409
    assert exc.value.detail == (
        "INVALID_STATE_TRANSITION"
    )


@pytest.mark.parametrize(
    "missing_field",
    [
        "pin_verified_at",
        "handover_confirmed_at",
        "handover_confirmed_by_user_id",
    ],
)
def test_missing_handover_evidence_returns_409(
    missing_field,
):
    organization = make_organization()

    pickup = make_pickup(
        **{missing_field: None}
    )

    db = make_db(pickup, make_request())

    with pytest.raises(HTTPException) as exc:
        get_collected_ngo_request(
            PICKUP_ID,
            organization,
            db,
        )

    assert exc.value.status_code == 409
    assert exc.value.detail == (
        "INVALID_STATE_TRANSITION"
    )


def test_missing_ngo_pickup_returns_404():
    organization = make_organization()
    db = make_db(None, None)

    with pytest.raises(APIException) as exc:
        get_collected_ngo_request(
            PICKUP_ID,
            organization,
            db,
        )

    assert exc.value.status_code == 404
    assert exc.value.code == "NOT_FOUND"

    db.scalar.assert_not_called()


def test_other_ngo_pickup_returns_404():
    organization = make_organization()
    db = make_db(make_pickup(), None)

    with pytest.raises(APIException) as exc:
        get_collected_ngo_request(
            PICKUP_ID,
            organization,
            db,
        )

    assert exc.value.status_code == 404
    assert exc.value.code == "NOT_FOUND"
    assert exc.value.message == "Pickup not found."


def test_ownership_checked_before_workflow_state():
    organization = make_organization()

    db = make_db(
        make_pickup(
            status=PickupStatus.scheduled,
            pin_verified_at=None,
            handover_confirmed_at=None,
        ),
        None,
    )

    with pytest.raises(APIException) as exc:
        get_collected_ngo_request(
            PICKUP_ID,
            organization,
            db,
        )

    assert exc.value.status_code == 404
    assert exc.value.code == "NOT_FOUND"


@pytest.mark.parametrize(
    "organization_type",
    [
        OrganizationType.restaurant,
        OrganizationType.bakery,
    ],
)
def test_business_cannot_record_distribution(
    organization_type,
):
    organization = make_organization(
        organization_type
    )

    db = make_db(make_pickup(), make_request())

    with pytest.raises(APIException) as exc:
        get_collected_ngo_request(
            PICKUP_ID,
            organization,
            db,
        )

    assert exc.value.status_code == 403
    assert exc.value.code == "FORBIDDEN"

    db.get.assert_not_called()
    db.scalar.assert_not_called()
