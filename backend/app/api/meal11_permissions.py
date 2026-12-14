
from fastapi import Depends
from sqlalchemy.orm import Session

from app.api.dependencies import (
    get_current_organization,
    get_current_ngo_donation_request,
    get_current_restaurant_donation_request,
)
from app.core.exception_handlers import APIException
from app.core.rbac import require_confirmed_handover
from app.db.session import get_db
from app.db.models.organization import Organization, OrganizationType
from app.db.models.donation_request import DonationRequest, RequestStatus
from app.db.models.pickup import Pickup


def _pickup_not_found() -> APIException:
    return APIException(
        status_code=404,
        code="NOT_FOUND",
        message="Pickup not found.",
    )


def _get_pickup(
    pickup_id: int,
    db: Session,
) -> Pickup:
    pickup = db.get(Pickup, pickup_id)

    if pickup is None:
        raise _pickup_not_found()

    return pickup


def get_approved_restaurant_pickup_request(
    pickup_id: int,
    organization: Organization = Depends(
        get_current_organization
    ),
    db: Session = Depends(get_db),
) -> DonationRequest:
    """
    Authorize pickup operations using a trusted pickup record
    and existing MEAL-81 organization authorization.
    """

    if organization.type not in {
        OrganizationType.restaurant,
        OrganizationType.bakery,
    }:
        raise APIException(
            status_code=403,
            code="FORBIDDEN",
            message="Only business organizations can verify pickups.",
        )

    pickup = _get_pickup(pickup_id, db)

    try:
        donation_request = get_current_restaurant_donation_request(
            request_id=pickup.request_id,
            organization=organization,
            db=db,
        )
    except APIException as exc:
        if exc.status_code == 404:
            raise _pickup_not_found() from exc
        raise

    if donation_request.status != RequestStatus.approved:
        raise APIException(
            status_code=403,
            code="FORBIDDEN",
            message="Pickup requires an approved donation request.",
        )

    return donation_request


def get_collected_ngo_request(
    pickup_id: int,
    organization: Organization,
    db: Session,
) -> DonationRequest:
    """
    Authorize NGO distribution using the pickup ID supplied
    through the validated distribution request body.

    The organization must come from MEAL-81's
    get_current_organization dependency.
    """

    if organization.type != OrganizationType.ngo:
        raise APIException(
            status_code=403,
            code="FORBIDDEN",
            message="Only NGO organizations can record distributions.",
        )

    pickup = _get_pickup(pickup_id, db)

    try:
        donation_request = get_current_ngo_donation_request(
            request_id=pickup.request_id,
            organization=organization,
            db=db,
        )
    except APIException as exc:
        if exc.status_code == 404:
            raise _pickup_not_found() from exc
        raise

    require_confirmed_handover(
        pickup.status,
        pin_verified=pickup.pin_verified_at is not None,
        handover_confirmed=pickup.handover_confirmed_at is not None,
        handover_actor_recorded=(
            pickup.handover_confirmed_by_user_id is not None
        ),
    )

    return donation_request
