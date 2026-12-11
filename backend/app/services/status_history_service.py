"""Helpers for recording state changes in the caller's database transaction."""
from datetime import datetime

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
    """Add a history row; commit or roll it back with the state change."""
    history = StatusHistory(
        entity_type=entity_type,
        entity_id=entity_id,
        old_status=old_status,
        new_status=new_status,
        changed_by_user_id=changed_by_user_id,
        changed_at=changed_at,
        change_reason=reason,
    )
    db.add(history)
    return history
