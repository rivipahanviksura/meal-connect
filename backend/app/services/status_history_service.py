
"""Shared service for recording entity status history."""

from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.db.models.status_history import StatusHistory


def record_status_change(
    db: Session,
    *,
    entity_type: str,
    entity_id: int,
    old_status: str | None,
    new_status: str,
    changed_by_user_id: int | None,
    changed_at: datetime,
    reason: str | None = None,
) -> StatusHistory:
    """
    Record a status change within the caller's transaction.

    The caller is responsible for committing or rolling back
    both the entity change and its history record.

    All timestamps must be timezone-aware.
    """

    if (
        changed_at.tzinfo is None
        or changed_at.utcoffset() is None
    ):
        raise ValueError(
            "Status history timestamp must be timezone-aware."
        )

    history = StatusHistory(
        entity_type=entity_type,
        entity_id=entity_id,
        old_status=old_status,
        new_status=new_status,
        changed_by_user_id=changed_by_user_id,
        changed_at=changed_at.astimezone(timezone.utc),
        change_reason=reason,
    )

    db.add(history)

    return history
