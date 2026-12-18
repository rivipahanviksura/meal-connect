"""Owner-scoped decisions using the transaction already opened by authentication."""

from datetime import datetime

from app.api.dependencies import BUSINESS_MEMBERSHIP_ROLES
from app.core.exception_handlers import APIException
from app.core.timezone import utc_now
from app.db.models.donation import Donation, DonationStatus
from app.db.models.donation_request import DonationRequest, RequestStatus
from app.db.models.organization import (
    MemberStatus,
    Organization,
    OrganizationMembership,
    OrganizationType,
    VerificationStatus,
)
from app.db.models.pickup import Pickup, PickupStatus
from app.db.models.user import AccountStatus, User, UserRole
from app.schemas.request_decisions import DecisionResponse, RequestPage, RequestView
from app.services.donation_availability import (
    DonationExpiredError,
    ensure_donation_not_expired,
    is_donation_requestable,
)
from app.services.status_history_service import record_status_change
from sqlalchemy import func, select
from sqlalchemy.orm import Session


def incoming_requests(
    db: Session,
    owner_id: int,
    donation_id: int,
    status: RequestStatus | None,
    page: int,
    page_size: int,
) -> RequestPage:
    owned = select(Donation.donation_id).where(
        Donation.donation_id == donation_id,
        Donation.organization_id == owner_id,
    )
    if db.scalar(owned) is None:
        raise APIException(404, "NOT_FOUND", "Donation not found.")

    criteria = [DonationRequest.donation_id.in_(owned)]
    if status is not None:
        criteria.append(DonationRequest.status == status)
    total = db.scalar(
        select(func.count()).select_from(DonationRequest).where(*criteria)
    )
    rows = db.scalars(
        select(DonationRequest)
        .where(*criteria)
        .order_by(DonationRequest.created_at.desc(), DonationRequest.request_id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    return RequestPage(
        data=[RequestView.model_validate(row) for row in rows],
        pagination={
            "page": page,
            "page_size": page_size,
            "total_items": total,
            "total_pages": (total + page_size - 1) // page_size,
        },
    )


def _check_access(db: Session, owner_id: int, actor_id: int) -> None:
    # Membership may have changed while this transaction waited on stock.
    permitted = db.scalar(
        select(Organization.organization_id)
        .join(
            OrganizationMembership,
            OrganizationMembership.organization_id == Organization.organization_id,
        )
        .join(User, User.user_id == OrganizationMembership.user_id)
        .where(
            Organization.organization_id == owner_id,
            Organization.type.in_(
                (OrganizationType.restaurant, OrganizationType.bakery)
            ),
            Organization.verification_status == VerificationStatus.approved,
            OrganizationMembership.member_status == MemberStatus.active,
            OrganizationMembership.membership_role.in_(BUSINESS_MEMBERSHIP_ROLES),
            User.user_id == actor_id,
            User.account_status == AccountStatus.active,
            User.role == UserRole.business_staff,
        )
        .with_for_update(read=True)
    )
    if permitted is None:
        raise APIException(403, "FORBIDDEN", "Active donor access is required.")


def _allocate(
    db: Session,
    donation: Donation,
    request: DonationRequest,
    actor_id: int,
    now: datetime,
) -> None:
    try:
        ensure_donation_not_expired(donation, now=now)
    except DonationExpiredError as exc:
        raise APIException(409, exc.code, str(exc)) from exc
    remaining = donation.total_quantity - donation.allocated_quantity
    if request.requested_quantity > remaining:
        raise APIException(409, "QUANTITY_CONFLICT", "Insufficient remaining quantity.")
    if not is_donation_requestable(donation, now=now):
        raise APIException(409, "INVALID_STATE_TRANSITION", "Donation is unavailable.")

    previous = donation.status
    donation.allocated_quantity += request.requested_quantity
    donation.updated_at = now
    donation.status = (
        DonationStatus.fully_allocated
        if request.requested_quantity == remaining
        else DonationStatus.partially_allocated
    )
    if previous != donation.status:
        record_status_change(
            db,
            entity_type="donation",
            entity_id=donation.donation_id,
            old_status=previous.value,
            new_status=donation.status.value,
            changed_by_user_id=actor_id,
            changed_at=now,
        )
    # PIN issuance belongs to the later authenticated NGO pickup workflow.
    pickup = Pickup(request_id=request.request_id, status=PickupStatus.assigned)
    db.add(pickup)
    db.flush()
    record_status_change(
        db,
        entity_type="pickup",
        entity_id=pickup.pickup_id,
        old_status=None,
        new_status=pickup.status.value,
        changed_by_user_id=actor_id,
        changed_at=now,
    )


def decide(
    db: Session,
    owner_id: int,
    actor_id: int,
    request_id: int,
    decision: RequestStatus,
    note: str | None,
) -> DecisionResponse:
    try:
        # Serialize approvals for different requests on the same donation.
        # Refresh ORM objects even if the caller already loaded them.
        donation = db.scalar(
            select(Donation)
            .join(DonationRequest, DonationRequest.donation_id == Donation.donation_id)
            .where(
                DonationRequest.request_id == request_id,
                Donation.organization_id == owner_id,
            )
            .with_for_update(of=Donation)
            .execution_options(populate_existing=True)
        )
        if donation is None:
            raise APIException(404, "NOT_FOUND", "Donation request not found.")
        request = db.scalar(
            select(DonationRequest)
            .where(
                DonationRequest.request_id == request_id,
                DonationRequest.donation_id == donation.donation_id,
            )
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        if request is None:
            raise APIException(404, "NOT_FOUND", "Donation request not found.")
        _check_access(db, owner_id, actor_id)
        if request.status != RequestStatus.pending or decision not in (
            RequestStatus.approved,
            RequestStatus.rejected,
        ):
            raise APIException(
                409, "INVALID_STATE_TRANSITION", "Only pending requests can be decided."
            )

        if decision == RequestStatus.approved:
            ngo = db.scalar(
                select(Organization.organization_id)
                .where(
                    Organization.organization_id == request.ngo_organization_id,
                    Organization.type == OrganizationType.ngo,
                    Organization.verification_status == VerificationStatus.approved,
                )
                .with_for_update(read=True)
            )
            if ngo is None:
                raise APIException(
                    409, "INVALID_STATE_TRANSITION", "NGO is not approved."
                )

        now = utc_now()
        request.status = decision
        request.reviewed_at = request.updated_at = now
        request.reviewed_by_user_id = actor_id
        request.decision_note = note or None
        if decision == RequestStatus.approved:
            _allocate(db, donation, request, actor_id, now)
        record_status_change(
            db,
            entity_type="donation_request",
            entity_id=request_id,
            old_status=RequestStatus.pending.value,
            new_status=decision.value,
            changed_by_user_id=actor_id,
            changed_at=now,
            reason=request.decision_note,
        )
        result = DecisionResponse(data=RequestView.model_validate(request))
        db.commit()
        return result
    except Exception:
        db.rollback()
        raise
