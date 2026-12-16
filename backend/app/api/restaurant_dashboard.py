from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.dependencies import (
    get_current_organization,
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
)
def restaurant_dashboard(
    current_user: User = Depends(
        require_roles(UserRole.business_staff)
    ),
    organization: Organization = Depends(
        get_current_organization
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
)
def restaurant_donations(
    filters: Annotated[RestaurantDonationQuery, Query()],
    current_user: User = Depends(
        require_roles(UserRole.business_staff)
    ),
    organization: Organization = Depends(
        get_current_organization
    ),
    db: Session = Depends(get_db),
) -> RestaurantDonationListResponse:

    return list_restaurant_donations(
        db,
        organization_id=organization.organization_id,
        filters=filters,
    )
