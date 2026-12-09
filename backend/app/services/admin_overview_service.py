
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.models.user import User, AccountStatus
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
    AdminUserStatistics,
    AdminOrganizationStatistics,
    AdminDonationStatistics,
    AdminRequestStatistics,
    AdminOverviewData,
    AdminOverviewResponse,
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

def get_donation_statistics(
    db: Session,
) -> AdminDonationStatistics:

    statement = (
        select(
            Donation.status,
            func.count(Donation.donation_id),
        )
        .group_by(Donation.status)
    )

    counts = dict(db.execute(statement).all())

    return AdminDonationStatistics(
        total=sum(counts.values()),
        draft=counts.get(DonationStatus.draft, 0),
        available=counts.get(DonationStatus.available, 0),
        partially_allocated=counts.get(
            DonationStatus.partially_allocated, 0
        ),
        fully_allocated=counts.get(
            DonationStatus.fully_allocated, 0
        ),
        collected=counts.get(DonationStatus.collected, 0),
        expired=counts.get(DonationStatus.expired, 0),
        cancelled=counts.get(DonationStatus.cancelled, 0),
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
