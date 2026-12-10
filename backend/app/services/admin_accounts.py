from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models.status_history import StatusHistory
from app.db.models.user import AccountStatus, User, UserRole


def list_accounts(db: Session) -> list[User]:
    return list(
        db.scalars(
            select(User)
            .where(User.role != UserRole.admin)
            .order_by(User.user_id)
        )
    )


def update_account_status(
    db: Session,
    *,
    account_id: int,
    admin_id: int,
    new_status: AccountStatus,
    reason: str,
) -> User:
    account = db.scalar(
        select(User)
        .where(User.user_id == account_id)
        .with_for_update()
    )
    if account is None:
        raise HTTPException(status_code=404, detail="NOT_FOUND")

    # Administrator accounts are provisioned internally and cannot be
    # disabled through the general account moderation endpoint.
    if account.role == UserRole.admin:
        raise HTTPException(status_code=403, detail="FORBIDDEN")

    old_status = account.account_status
    if old_status == new_status:
        return account

    # Disabled accounts may be activated, but suspension is only valid for
    # accounts that have already entered the active moderation lifecycle.
    if old_status == AccountStatus.disabled and new_status != AccountStatus.active:
        raise HTTPException(status_code=409, detail="INVALID_STATE_TRANSITION")

    account.account_status = new_status
    account.updated_at = datetime.now(timezone.utc)
    db.add(
        StatusHistory(
            entity_type="user_account",
            entity_id=account.user_id,
            old_status=old_status.value,
            new_status=new_status.value,
            changed_by_user_id=admin_id,
            change_reason=reason,
        )
    )
    db.commit()
    db.refresh(account)
    return account
