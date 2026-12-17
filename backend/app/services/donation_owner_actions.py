"""Determine available actions for an owned donation listing."""

from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models.donation import Donation, DonationStatus
from app.db.models.donation_request import DonationRequest, RequestStatus
from app.db.models.pickup import Pickup


def get_donation_owner_actions(
    db: Session,
    donation: Donation,
    organization_id: int,
) -> dict[str, bool]:
    denied = {
        "can_edit": False,
        "can_cancel": False,
    }

    # Only the owning organization can manage the listing.
    if donation.organization_id != organization_id:
        return denied

    # Only draft and available donations can be managed.
    if donation.status not in (
        DonationStatus.draft,
        DonationStatus.available,
    ):
        return denied

    # Expired available donations cannot be managed.
    if donation.status == DonationStatus.available:
        deadline = donation.pickup_deadline

        if deadline.tzinfo is None or deadline.utcoffset() is None:
            return denied

        if deadline <= datetime.now(timezone.utc):
            return denied

    # Allocated donations cannot be cancelled.
    if donation.allocated_quantity != 0:
        return {
            "can_edit": True,
            "can_cancel": False,
        }

    active_request = db.scalar(
        select(DonationRequest.request_id)
        .where(
            DonationRequest.donation_id == donation.donation_id,
            DonationRequest.status.in_(
                (
                    RequestStatus.pending,
                    RequestStatus.approved,
                    RequestStatus.fulfilled,
                )
            ),
        )
        .limit(1)
    )

    existing_pickup = db.scalar(
        select(Pickup.pickup_id)
        .join(
            DonationRequest,
            Pickup.request_id == DonationRequest.request_id,
        )
        .where(
            DonationRequest.donation_id == donation.donation_id
        )
        .limit(1)
    )

    return {
        "can_edit": True,
        "can_cancel": (
            active_request is None
            and existing_pickup is None
        ),
    }
