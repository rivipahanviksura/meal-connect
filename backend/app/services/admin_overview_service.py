
from datetime import datetime, timezone

from sqlalchemy import String, case, cast, func, or_, select
from sqlalchemy.orm import Session

from app.core.timezone import utc_now

from app.db.models.user import User, AccountStatus, UserRole
from app.db.models.status_history import StatusHistory
from app.db.models.organization import (
    Organization,
    VerificationStatus,
)
from app.db.models.donation import Donation, DonationStatus
from app.db.models.donation_request import (
    DonationRequest,
    RequestStatus,
)

from app.schemas.admin_overview import (
    AdminHistoryQuery,
    AdminHistoryRecord,
    AdminHistoryListResponse,
    AdminUserStatistics,
    AdminOrganizationStatistics,
    AdminDonationStatistics,
    AdminRequestStatistics,
    AdminOverviewData,
    AdminOverviewResponse,
    AdminPagination,
    AdminOrganizationQuery,
    AdminOrganizationRecord,
    AdminOrganizationListResponse,
    AdminDonationQuery,
    AdminDonationRecord,
    AdminDonationListResponse,
    AdminRequestQuery,
    AdminRequestRecord,
    AdminRequestListResponse,
    AdminUserQuery,
    AdminUserRecord,
    AdminUserListResponse,
)


# ==========================================================
# User Statistics
# ==========================================================

def get_user_statistics(
    db: Session,
) -> AdminUserStatistics:

    statement = (
        select(
            User.account_status,
            func.count(User.user_id),
        )
        .group_by(User.account_status)
    )

    counts = dict(db.execute(statement).all())

    return AdminUserStatistics(
        total=sum(counts.values()),
        active=counts.get(AccountStatus.active, 0),
        suspended=counts.get(AccountStatus.suspended, 0),
        disabled=counts.get(AccountStatus.disabled, 0),
    )


# ==========================================================
# Organization Statistics
# ==========================================================

def get_organization_statistics(
    db: Session,
) -> AdminOrganizationStatistics:

    draft_count = db.scalar(
        select(func.count(Organization.organization_id))
        .where(Organization.submitted_at.is_(None))
    ) or 0

    statement = (
        select(
            Organization.verification_status,
            func.count(Organization.organization_id),
        )
        .where(Organization.submitted_at.is_not(None))
        .group_by(Organization.verification_status)
    )

    counts = dict(db.execute(statement).all())

    return AdminOrganizationStatistics(
        total=draft_count + sum(counts.values()),
        draft=draft_count,
        pending=counts.get(VerificationStatus.pending, 0),
        approved=counts.get(VerificationStatus.approved, 0),
        rejected=counts.get(VerificationStatus.rejected, 0),
        suspended=counts.get(VerificationStatus.suspended, 0),
    )


# ==========================================================
# Donation Statistics
# ==========================================================

def effective_donation_status(now: datetime):
    """Resolve elapsed active donations without mutating records."""

    return case(
        (
            Donation.status.in_(
                (
                    DonationStatus.available,
                    DonationStatus.partially_allocated,
                )
            )
            & (Donation.pickup_deadline <= now),
            DonationStatus.expired.value,
        ),
        else_=cast(Donation.status, String),
    )


def get_donation_statistics(
    db: Session,
) -> AdminDonationStatistics:

    status = effective_donation_status(
        utc_now()
    ).label("effective_status")

    statement = (
        select(
            status,
            func.count(Donation.donation_id),
        )
        .group_by("effective_status")
    )

    counts = dict(db.execute(statement).all())

    return AdminDonationStatistics(
        total=sum(counts.values()),
        draft=counts.get("draft", 0),
        available=counts.get("available", 0),
        partially_allocated=counts.get(
            "partially_allocated", 0
        ),
        fully_allocated=counts.get("fully_allocated", 0),
        collected=counts.get("collected", 0),
        expired=counts.get("expired", 0),
        cancelled=counts.get("cancelled", 0),
    )


# ==========================================================
# Donation Request Statistics
# ==========================================================

def get_request_statistics(
    db: Session,
) -> AdminRequestStatistics:

    statement = (
        select(
            DonationRequest.status,
            func.count(DonationRequest.request_id),
        )
        .group_by(DonationRequest.status)
    )

    counts = dict(db.execute(statement).all())

    return AdminRequestStatistics(
        total=sum(counts.values()),
        pending=counts.get(RequestStatus.pending, 0),
        approved=counts.get(RequestStatus.approved, 0),
        rejected=counts.get(RequestStatus.rejected, 0),
        cancelled=counts.get(RequestStatus.cancelled, 0),
        fulfilled=counts.get(RequestStatus.fulfilled, 0),
    )


# ==========================================================
# Combined Admin Dashboard Overview
# ==========================================================

def get_admin_overview(
    db: Session,
) -> AdminOverviewResponse:

    return AdminOverviewResponse(
        data=AdminOverviewData(
            users=get_user_statistics(db),
            organizations=get_organization_statistics(db),
            donations=get_donation_statistics(db),
            requests=get_request_statistics(db),
            generated_at=datetime.now(timezone.utc),
        )
    )

# ==========================================================
# Shared Pagination Helper
# ==========================================================

def build_pagination(
    *,
    page: int,
    page_size: int,
    total_items: int,
) -> AdminPagination:

    total_pages = (
        (total_items + page_size - 1) // page_size
    )

    return AdminPagination(
        page=page,
        page_size=page_size,
        total_items=total_items,
        total_pages=total_pages,
    )

# ==========================================================
# User Records and Filtering
# ==========================================================

def list_admin_users(
    db: Session,
    filters: AdminUserQuery,
) -> AdminUserListResponse:

    conditions = []

    # Search users by name or email.
    if filters.search is not None:
        conditions.append(
            or_(
                User.first_name.icontains(
                    filters.search,
                    autoescape=True,
                ),
                User.last_name.icontains(
                    filters.search,
                    autoescape=True,
                ),
                User.email.icontains(
                    filters.search,
                    autoescape=True,
                ),
            )
        )

    # Filter by user role.
    if filters.role is not None:
        conditions.append(
            User.role == filters.role
        )

    # Filter by account status.
    if filters.account_status is not None:
        conditions.append(
            User.account_status == filters.account_status
        )

    # Count matching records before pagination.
    count_statement = (
        select(func.count(User.user_id))
        .where(*conditions)
    )

    total_items = db.scalar(count_statement) or 0

    offset = (filters.page - 1) * filters.page_size

    # Retrieve only permitted fields.
    statement = (
        select(
            User.user_id,
            User.first_name,
            User.last_name,
            User.email,
            User.role,
            User.account_status,
            User.created_at,
            User.updated_at,
        )
        .where(*conditions)
        .order_by(
            User.created_at.desc(),
            User.user_id.desc(),
        )
        .offset(offset)
        .limit(filters.page_size)
    )

    rows = db.execute(statement).mappings().all()

    records = [
        AdminUserRecord.model_validate(row)
        for row in rows
    ]

    return AdminUserListResponse(
        data=records,
        pagination=build_pagination(
            page=filters.page,
            page_size=filters.page_size,
            total_items=total_items,
        ),
    )

# ==========================================================
# Organization Records and Filtering
# ==========================================================

def list_admin_organizations(
    db: Session,
    filters: AdminOrganizationQuery,
) -> AdminOrganizationListResponse:

    conditions = []

    if filters.search is not None:
        conditions.append(
            or_(
                Organization.name.icontains(
                    filters.search,
                    autoescape=True,
                ),
                Organization.registration_number.icontains(
                    filters.search,
                    autoescape=True,
                ),
            )
        )

    if filters.organization_type is not None:
        conditions.append(
            Organization.type == filters.organization_type
        )

    if filters.verification_status is not None:
        conditions.extend([
            Organization.submitted_at.is_not(None),
            Organization.verification_status
            == filters.verification_status,
        ])

    if filters.is_draft is True:
        conditions.append(
            Organization.submitted_at.is_(None)
        )

    elif filters.is_draft is False:
        conditions.append(
            Organization.submitted_at.is_not(None)
        )

    # Count all matching records before pagination.
    count_statement = (
        select(func.count(Organization.organization_id))
        .where(*conditions)
    )

    total_items = db.scalar(count_statement) or 0

    offset = (filters.page - 1) * filters.page_size

    # Retrieve only the requested page.
    statement = (
        select(Organization)
        .where(*conditions)
        .order_by(
            Organization.created_at.desc(),
            Organization.organization_id.desc(),
        )
        .offset(offset)
        .limit(filters.page_size)
    )

    organizations = db.scalars(statement).all()

    records = [
        AdminOrganizationRecord(
            organization_id=organization.organization_id,
            name=organization.name,
            organization_type=organization.type,
            registration_number=organization.registration_number,
            city=organization.city,
            verification_status=organization.verification_status,
            is_draft=organization.submitted_at is None,
            submitted_at=organization.submitted_at,
            created_at=organization.created_at,
            updated_at=organization.updated_at,
        )
        for organization in organizations
    ]

    return AdminOrganizationListResponse(
        data=records,
        pagination=build_pagination(
            page=filters.page,
            page_size=filters.page_size,
            total_items=total_items,
        ),
    )

# ==========================================================
# Donation Records and Filtering
# ==========================================================

def list_admin_donations(
    db: Session,
    filters: AdminDonationQuery,
) -> AdminDonationListResponse:

    status = effective_donation_status(utc_now())
    conditions = []

    if filters.search is not None:
        conditions.append(
            or_(
                Donation.title.icontains(
                    filters.search,
                    autoescape=True,
                ),
                Organization.name.icontains(
                    filters.search,
                    autoescape=True,
                ),
            )
        )

    if filters.status is not None:
        conditions.append(
            status == filters.status.value
        )

    if filters.organization_id is not None:
        conditions.append(
            Donation.organization_id
            == filters.organization_id
        )

    if filters.category is not None:
        conditions.append(
            func.lower(Donation.category)
            == filters.category.lower()
        )

    if filters.city is not None:
        conditions.append(
            func.lower(Donation.pickup_city)
            == filters.city.lower()
        )

    # Count matching donation records before pagination.
    count_statement = (
        select(func.count(Donation.donation_id))
        .select_from(Donation)
        .join(
            Organization,
            Organization.organization_id
            == Donation.organization_id,
        )
        .where(*conditions)
    )

    total_items = db.scalar(count_statement) or 0

    offset = (filters.page - 1) * filters.page_size

    # Retrieve the requested page with publisher information.
    statement = (
        select(
            Donation,
            Organization.name.label("organization_name"),
            status.label("effective_status"),
        )
        .join(
            Organization,
            Organization.organization_id
            == Donation.organization_id,
        )
        .where(*conditions)
        .order_by(
            Donation.created_at.desc(),
            Donation.donation_id.desc(),
        )
        .offset(offset)
        .limit(filters.page_size)
    )

    rows = db.execute(statement).all()

    records = [
        AdminDonationRecord(
            donation_id=donation.donation_id,
            organization_id=donation.organization_id,
            organization_name=organization_name,

            title=donation.title,
            category=donation.category,

            total_quantity=donation.total_quantity,
            allocated_quantity=donation.allocated_quantity,
            remaining_quantity=(
                donation.total_quantity
                - donation.allocated_quantity
            ),
            quantity_unit=donation.quantity_unit,

            pickup_city=donation.pickup_city,
            available_from=donation.available_from,
            pickup_deadline=donation.pickup_deadline,

            status=DonationStatus(effective_status),

            created_at=donation.created_at,
            updated_at=donation.updated_at,
        )
        for donation, organization_name, effective_status in rows
    ]

    return AdminDonationListResponse(
        data=records,
        pagination=build_pagination(
            page=filters.page,
            page_size=filters.page_size,
            total_items=total_items,
        ),
    )

# ==========================================================
# Donation Request Records and Filtering
# ==========================================================

def list_admin_requests(
    db: Session,
    filters: AdminRequestQuery,
) -> AdminRequestListResponse:

    conditions = []

    if filters.search is not None:
        conditions.append(
            or_(
                Donation.title.icontains(
                    filters.search,
                    autoescape=True,
                ),
                Organization.name.icontains(
                    filters.search,
                    autoescape=True,
                ),
            )
        )

    if filters.status is not None:
        conditions.append(
            DonationRequest.status == filters.status
        )

    if filters.donation_id is not None:
        conditions.append(
            DonationRequest.donation_id
            == filters.donation_id
        )

    if filters.ngo_organization_id is not None:
        conditions.append(
            DonationRequest.ngo_organization_id
            == filters.ngo_organization_id
        )

    # Count matching request records before pagination.
    count_statement = (
        select(func.count(DonationRequest.request_id))
        .select_from(DonationRequest)
        .join(
            Donation,
            Donation.donation_id
            == DonationRequest.donation_id,
        )
        .join(
            Organization,
            Organization.organization_id
            == DonationRequest.ngo_organization_id,
        )
        .where(*conditions)
    )

    total_items = db.scalar(count_statement) or 0

    offset = (filters.page - 1) * filters.page_size

    # Retrieve the requested page with donation and NGO details.
    statement = (
        select(
            DonationRequest,
            Donation.title.label("donation_title"),
            Donation.quantity_unit,
            Organization.name.label("ngo_organization_name"),
        )
        .select_from(DonationRequest)
        .join(
            Donation,
            Donation.donation_id
            == DonationRequest.donation_id,
        )
        .join(
            Organization,
            Organization.organization_id
            == DonationRequest.ngo_organization_id,
        )
        .where(*conditions)
        .order_by(
            DonationRequest.created_at.desc(),
            DonationRequest.request_id.desc(),
        )
        .offset(offset)
        .limit(filters.page_size)
    )

    rows = db.execute(statement).all()

    records = [
        AdminRequestRecord(
            request_id=request.request_id,

            donation_id=request.donation_id,
            donation_title=donation_title,

            ngo_organization_id=request.ngo_organization_id,
            ngo_organization_name=ngo_name,

            requested_quantity=request.requested_quantity,
            quantity_unit=quantity_unit,

            status=request.status,

            created_at=request.created_at,
            updated_at=request.updated_at,
        )
        for request, donation_title, quantity_unit, ngo_name in rows
    ]

    return AdminRequestListResponse(
        data=records,
        pagination=build_pagination(
            page=filters.page,
            page_size=filters.page_size,
            total_items=total_items,
        ),
    )


def list_admin_history(
    db: Session,
    filters: AdminHistoryQuery,
) -> AdminHistoryListResponse:

    conditions = [
        StatusHistory.entity_type.in_(
            (
                "user_account",
                "organization",
                "organization_document",
            )
        ),
        User.role == UserRole.admin,
    ]

    if filters.entity_type is not None:
        conditions.append(
            StatusHistory.entity_type == filters.entity_type
        )

    total = db.scalar(
        select(func.count(StatusHistory.status_history_id))
        .join(
            User,
            User.user_id == StatusHistory.changed_by_user_id,
        )
        .where(*conditions)
    ) or 0

    rows = db.execute(
        select(
            StatusHistory,
            User.first_name,
            User.last_name,
        )
        .join(
            User,
            User.user_id == StatusHistory.changed_by_user_id,
        )
        .where(*conditions)
        .order_by(
            StatusHistory.changed_at.desc(),
            StatusHistory.status_history_id.desc(),
        )
        .offset((filters.page - 1) * filters.page_size)
        .limit(filters.page_size)
    ).all()

    return AdminHistoryListResponse(
        data=[
            AdminHistoryRecord(
                status_history_id=history.status_history_id,
                entity_type=history.entity_type,
                entity_id=history.entity_id,
                old_status=history.old_status,
                new_status=history.new_status,
                changed_by_user_id=history.changed_by_user_id,
                changed_by_name=f"{first_name} {last_name}".strip(),
                change_reason=history.change_reason,
                changed_at=history.changed_at,
            )
            for history, first_name, last_name in rows
        ],
        pagination=build_pagination(
            page=filters.page,
            page_size=filters.page_size,
            total_items=total,
        ),
    )
