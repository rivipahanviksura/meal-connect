from typing import Annotated

from fastapi import APIRouter, Depends, Path
from sqlalchemy.orm import Session

from app.api.dependencies import require_roles
from app.db.models.user import AccountStatus, User, UserRole
from app.db.session import get_db
from app.schemas.admin_account import (
    AdminAccountListResponse,
    AdminAccountResponse,
    AdminAccountStatusUpdate,
)
from app.services.admin_accounts import list_accounts, update_account_status


router = APIRouter(prefix="/admin/accounts", tags=["Admin Account Moderation"])
AccountId = Annotated[int, Path(gt=0, le=2**63 - 1)]


@router.get("", response_model=AdminAccountListResponse)
def get_accounts(
    admin: User = Depends(require_roles(UserRole.admin)),
    db: Session = Depends(get_db),
):
    return {"data": list_accounts(db)}


@router.patch("/{account_id}/status", response_model=AdminAccountResponse)
def change_account_status(
    account_id: AccountId,
    payload: AdminAccountStatusUpdate,
    admin: User = Depends(require_roles(UserRole.admin)),
    db: Session = Depends(get_db),
):
    return {
        "data": update_account_status(
            db,
            account_id=account_id,
            admin_id=admin.user_id,
            new_status=AccountStatus(payload.account_status),
            reason=payload.reason,
        )
    }
