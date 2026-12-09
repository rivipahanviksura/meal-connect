
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.dependencies import require_roles
from app.db.models.user import User, UserRole
from app.db.session import get_db

from app.schemas.admin_overview import (
    AdminOverviewResponse,
    AdminOrganizationQuery,
    AdminOrganizationListResponse,
    AdminDonationQuery,
    AdminDonationListResponse,
    AdminRequestQuery,
    AdminRequestListResponse,
)

from app.services.admin_overview_service import (
    get_admin_overview,
    list_admin_organizations,
    list_admin_donations,
    list_admin_requests,
)


router = APIRouter(
    prefix="/admin",
    tags=["Admin Overview and Records"],
)


# ==========================================================
# Admin Dashboard Overview
# ==========================================================

@router.get(
    "/overview",
    response_model=AdminOverviewResponse,
    summary="Get admin dashboard statistics",
)
def admin_overview(
    current_admin: User = Depends(
        require_roles(UserRole.admin)
    ),
    db: Session = Depends(get_db),
) -> AdminOverviewResponse:

    return get_admin_overview(db)


# ==========================================================
# Admin Organization Records
# ==========================================================

@router.get(
    "/organizations",
    response_model=AdminOrganizationListResponse,
    summary="List organization records",
)
def admin_organizations(
    filters: Annotated[AdminOrganizationQuery, Query()],
    current_admin: User = Depends(
        require_roles(UserRole.admin)
    ),
    db: Session = Depends(get_db),
) -> AdminOrganizationListResponse:

    return list_admin_organizations(db, filters)


# ==========================================================
# Admin Donation Records
# ==========================================================

@router.get(
    "/donations",
    response_model=AdminDonationListResponse,
    summary="List donation records",
)
def admin_donations(
    filters: Annotated[AdminDonationQuery, Query()],
    current_admin: User = Depends(
        require_roles(UserRole.admin)
    ),
    db: Session = Depends(get_db),
) -> AdminDonationListResponse:

    return list_admin_donations(db, filters)


# ==========================================================
# Admin Donation Request Records
# ==========================================================

@router.get(
    "/requests",
    response_model=AdminRequestListResponse,
    summary="List donation request records",
)
def admin_requests(
    filters: Annotated[AdminRequestQuery, Query()],
    current_admin: User = Depends(
        require_roles(UserRole.admin)
    ),
    db: Session = Depends(get_db),
) -> AdminRequestListResponse:

    return list_admin_requests(db, filters)
