
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.dependencies import require_roles
from app.db.models.user import User, UserRole
from app.db.session import get_db

from app.schemas.admin_overview import (
    AdminHistoryListResponse,
    AdminHistoryQuery,
    AdminOverviewResponse,
    AdminOrganizationQuery,
    AdminOrganizationListResponse,
    AdminDonationQuery,
    AdminDonationListResponse,
    AdminRequestQuery,
    AdminRequestListResponse,
    AdminUserQuery,
    AdminUserListResponse,
)

from app.services.admin_overview_service import (
    get_admin_overview,
    list_admin_history,
    list_admin_organizations,
    list_admin_donations,
    list_admin_requests,
    list_admin_users,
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
# Admin User Records
# ==========================================================

@router.get(
    "/users",
    response_model=AdminUserListResponse,
    summary="List user records",
)
def admin_users(
    filters: Annotated[AdminUserQuery, Query()],
    current_admin: User = Depends(
        require_roles(UserRole.admin)
    ),
    db: Session = Depends(get_db),
) -> AdminUserListResponse:

    return list_admin_users(db, filters)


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


@router.get(
    "/history",
    response_model=AdminHistoryListResponse,
    summary="List administrative audit history",
)
def admin_history(
    filters: Annotated[AdminHistoryQuery, Query()],
    current_admin: User = Depends(
        require_roles(UserRole.admin)
    ),
    db: Session = Depends(get_db),
) -> AdminHistoryListResponse:
    return list_admin_history(db, filters)
