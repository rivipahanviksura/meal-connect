"""Shared audit tracking for donation listing changes."""

from datetime import datetime

from sqlalchemy.orm import Session

from app.db.models.donation import Donation
from app.db.models.status_history import StatusHistory


def record_listing_update(
    db: Session,
    donation: Donation,
    *,
    changed_by_user_id: int,
    changed_fields: list[str],
    changed_at: datetime,
) -> None:
    """Record listing modifications without changing its status."""

    current_status = donation.status.value

    db.add(
        StatusHistory(
            entity_type="donation",
            entity_id=donation.donation_id,
            old_status=current_status,
            new_status=current_status,
            changed_by_user_id=changed_by_user_id,
            change_reason=(
                "Listing updated: "
                + ", ".join(sorted(changed_fields))
            ),
            changed_at=changed_at,
        )
    )
