from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.dependencies import (
    get_current_restaurant_organization,
    require_roles,
)
from app.db.models.organization import Organization
from app.db.models.user import User, UserRole
from app.db.session import get_db

from app.schemas.restaurant_dashboard import (
    RestaurantDashboardResponse,
    RestaurantDonationQuery,
    RestaurantDonationListResponse,
)

from app.services.restaurant_dashboard_service import (
    get_restaurant_dashboard,
    list_restaurant_donations,
)


router = APIRouter(
    prefix="/restaurant",
    tags=["Restaurant Dashboard and Donations"],
)


@router.get(
    "/dashboard",
    response_model=RestaurantDashboardResponse,
    summary="Get Restaurant dashboard summary",
    description=(
        "Returns persisted donation counts and the five most recently "
        "created donations for the authenticated, verified Restaurant."
    ),
)
def restaurant_dashboard(
    current_user: User = Depends(
        require_roles(UserRole.business_staff)
    ),
    organization: Organization = Depends(
        get_current_restaurant_organization
    ),
    db: Session = Depends(get_db),
) -> RestaurantDashboardResponse:

    return get_restaurant_dashboard(
        db,
        organization_id=organization.organization_id,
    )


@router.get(
    "/donations",
    response_model=RestaurantDonationListResponse,
    summary="List the authenticated Restaurant's donations",
    description=(
        "Returns only donations owned by the authenticated, verified "
        "Restaurant. Supports status filtering, sorting and bounded pagination."
    ),
)
def restaurant_donations(
    filters: Annotated[RestaurantDonationQuery, Query()],
    current_user: User = Depends(
        require_roles(UserRole.business_staff)
    ),
    organization: Organization = Depends(
        get_current_restaurant_organization
    ),
    db: Session = Depends(get_db),
) -> RestaurantDonationListResponse:

    return list_restaurant_donations(
        db,
        organization_id=organization.organization_id,
        filters=filters,
    )
