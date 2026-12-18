
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel

from app.api.dependencies import (
    get_current_user,
    get_current_organization,
)
from app.api.meal11_permissions import (
    get_approved_restaurant_pickup_request,
    get_collected_ngo_request,
)
from app.core.exception_handlers import (
    register_exception_handlers,
)
from app.db.session import get_db
from app.db.models.organization import (
    Organization,
    OrganizationType,
    VerificationStatus,
    MembershipRole,
)
from app.db.models.donation_request import (
    DonationRequest,
    RequestStatus,
)
from app.db.models.pickup import PickupStatus
from app.db.models.user import UserRole, AccountStatus


class DistributionBody(BaseModel):
    pickup_id: int


@pytest.fixture
def setup():
    app = FastAPI()
    register_exception_handlers(app)

    now = datetime.now(timezone.utc)

    user = SimpleNamespace(
        user_id=10,
        role=UserRole.ngo_staff,
        account_status=AccountStatus.active,
    )

    organization = SimpleNamespace(
        organization_id=5,
        type=OrganizationType.ngo,
        verification_status=VerificationStatus.approved,
    )

    membership = SimpleNamespace(
        membership_role=MembershipRole.owner,
    )

    pickup = SimpleNamespace(
        pickup_id=100,
        request_id=25,
        status=PickupStatus.picked_up,
        pin_verified_at=now,
        handover_confirmed_at=now,
        handover_confirmed_by_user_id=20,
    )

    donation_request = SimpleNamespace(
        request_id=25,
        ngo_organization_id=5,
        status=RequestStatus.approved,
    )

    db = MagicMock()
    db.get.return_value = pickup
    db.scalar.return_value = donation_request
    db.execute.return_value.all.return_value = [
        (membership, organization)
    ]

    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_current_user] = (
        lambda: user
    )

    # Test-only routes. Not production API endpoints.
    @app.post("/test/pickups/{pickup_id}/verify")
    def verify_pickup(
        request: DonationRequest = Depends(
            get_approved_restaurant_pickup_request
        ),
    ):
        return {"request_id": request.request_id}

    @app.post("/test/distributions")
    def record_distribution(
        body: DistributionBody,
        current_org: Organization = Depends(
            get_current_organization
        ),
    ):
        request = get_collected_ngo_request(
            body.pickup_id,
            current_org,
            db,
        )

        return {"request_id": request.request_id}

    with TestClient(app) as client:
        yield SimpleNamespace(
            app=app,
            client=client,
            user=user,
            organization=organization,
            pickup=pickup,
            db=db,
        )


def distribute(setup):
    return setup.client.post(
        "/test/distributions",
        json={"pickup_id": 100},
    )


def test_distribution_requires_authentication(setup):
    setup.app.dependency_overrides.pop(
        get_current_user
    )

    response = distribute(setup)

    assert response.status_code == 401
    assert response.json()["error"]["code"] == (
        "AUTH_REQUIRED"
    )


def test_verified_ngo_distribution_allowed(setup):
    response = distribute(setup)

    assert response.status_code == 200
    assert response.json() == {"request_id": 25}


def test_inactive_account_denied(setup):
    setup.user.account_status = AccountStatus.disabled

    response = distribute(setup)

    assert response.status_code == 403
    assert response.json()["error"]["code"] == (
        "FORBIDDEN"
    )


def test_unapproved_ngo_denied(setup):
    setup.organization.verification_status = (
        VerificationStatus.pending
    )

    response = distribute(setup)

    assert response.status_code == 403


def test_missing_membership_denied(setup):
    setup.db.execute.return_value.all.return_value = []

    response = distribute(setup)

    assert response.status_code == 403


def test_admin_cannot_record_ngo_distribution(setup):
    setup.user.role = UserRole.admin

    response = distribute(setup)

    assert response.status_code == 403


def test_other_ngo_pickup_hidden(setup):
    setup.db.scalar.return_value = None

    response = distribute(setup)

    assert response.status_code == 404
    assert response.json()["error"]["code"] == (
        "NOT_FOUND"
    )


def test_missing_pickup_hidden(setup):
    setup.db.get.return_value = None

    response = distribute(setup)

    assert response.status_code == 404
    assert response.json()["error"]["code"] == (
        "NOT_FOUND"
    )


def test_distribution_before_handover_returns_409(setup):
    setup.pickup.status = PickupStatus.scheduled

    response = distribute(setup)

    assert response.status_code == 409

    error = response.json()["error"]

    assert error["code"] == "INVALID_STATE_TRANSITION"
    assert error["fields"] == []


@pytest.mark.parametrize(
    "field",
    [
        "pin_verified_at",
        "handover_confirmed_at",
        "handover_confirmed_by_user_id",
    ],
)
def test_missing_handover_evidence_returns_409(
    setup,
    field,
):
    setattr(setup.pickup, field, None)

    response = distribute(setup)

    assert response.status_code == 409
    assert response.json()["error"]["code"] == (
        "INVALID_STATE_TRANSITION"
    )


def test_ngo_cannot_verify_pickup(setup):
    response = setup.client.post(
        "/test/pickups/100/verify"
    )

    assert response.status_code == 403


@pytest.mark.parametrize(
    "organization_type",
    [
        OrganizationType.restaurant,
        OrganizationType.bakery,
    ],
)
def test_owning_business_can_verify_pickup(
    setup,
    organization_type,
):
    setup.user.role = UserRole.business_staff
    setup.organization.type = organization_type

    response = setup.client.post(
        "/test/pickups/100/verify"
    )

    assert response.status_code == 200
    assert response.json() == {"request_id": 25}


def test_other_business_pickup_hidden(setup):
    setup.user.role = UserRole.business_staff
    setup.organization.type = OrganizationType.restaurant
    setup.db.scalar.return_value = None

    response = setup.client.post(
        "/test/pickups/100/verify"
    )

    assert response.status_code == 404
    assert response.json()["error"]["code"] == (
        "NOT_FOUND"
    )


def test_business_cannot_record_distribution(setup):
    setup.user.role = UserRole.business_staff
    setup.organization.type = OrganizationType.restaurant

    response = distribute(setup)

    assert response.status_code == 403


def test_ownership_checked_before_invalid_state(setup):
    setup.pickup.status = PickupStatus.scheduled
    setup.db.scalar.return_value = None

    response = distribute(setup)

    assert response.status_code == 404
    assert response.json()["error"]["code"] == (
        "NOT_FOUND"
    )
