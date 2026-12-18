from datetime import datetime, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Path, Query
from pydantic import BaseModel, field_serializer
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_organization, require_roles
from app.core.exception_handlers import APIException
from app.db.models.donation import Donation
from app.db.models.donation_request import DonationRequest
from app.db.models.pickup import Pickup
from app.db.models.status_history import StatusHistory
from app.db.models.user import User, UserRole
from app.db.session import get_db

router = APIRouter(prefix="/status-history", tags=["Status History"])
HistoryEntity = Literal["donation", "donation_request", "pickup"]
history_user = require_roles(
    UserRole.admin,
    UserRole.business_staff,
    UserRole.ngo_staff,
)


class HistoryEntry(BaseModel):
    status_history_id: int
    old_status: str | None
    new_status: str
    changed_at: datetime

    @field_serializer("changed_at", when_used="json")
    def serialize_changed_at(self, value: datetime) -> datetime:
        return value.astimezone(timezone.utc)


class HistoryPagination(BaseModel):
    page: int
    page_size: int
    total_items: int
    total_pages: int


class HistoryResponse(BaseModel):
    data: list[HistoryEntry]
    pagination: HistoryPagination


def visible_entity_query(
    entity_type: HistoryEntity,
    entity_id: int,
    role: UserRole,
    organization_id: int | None,
):
    if entity_type == "donation":
        query = select(Donation.donation_id).where(
            Donation.donation_id == entity_id,
        )
        # Donation history is owner/admin-only, even when an NGO has a
        # related request. NGOs may read their own request and pickup history.
        if role == UserRole.ngo_staff:
            return None
        if role == UserRole.business_staff:
            query = query.where(Donation.organization_id == organization_id)
        return query

    if entity_type == "donation_request":
        query = select(DonationRequest.request_id).where(
            DonationRequest.request_id == entity_id,
        )
    else:
        query = (
            select(Pickup.pickup_id)
            .join(DonationRequest, Pickup.request_id == DonationRequest.request_id)
            .where(Pickup.pickup_id == entity_id)
        )

    if role == UserRole.ngo_staff:
        query = query.where(DonationRequest.ngo_organization_id == organization_id)
    elif role == UserRole.business_staff:
        query = query.join(Donation, DonationRequest.donation_id == Donation.donation_id)
        query = query.where(Donation.organization_id == organization_id)
    return query


@router.get("/{entity_type}/{entity_id}", response_model=HistoryResponse)
def list_status_history(
    entity_type: HistoryEntity,
    entity_id: Annotated[int, Path(ge=1, le=2**63 - 1)],
    current_user: Annotated[User, Depends(history_user)],
    db: Annotated[Session, Depends(get_db)],
    page: Annotated[int, Query(ge=1, le=2**31 - 1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
):
    organization_id = None
    if current_user.role != UserRole.admin:
        organization = get_current_organization(current_user=current_user, db=db)
        organization_id = organization.organization_id

    entity = visible_entity_query(
        entity_type, entity_id, current_user.role, organization_id,
    )
    if entity is None or db.scalar(entity) is None:
        raise APIException(
            status_code=404,
            code="NOT_FOUND",
            message="History resource not found.",
        )

    filters = (
        StatusHistory.entity_type == entity_type,
        StatusHistory.entity_id == entity_id,
    )
    total_items = db.scalar(
        select(func.count()).select_from(StatusHistory).where(*filters),
    )
    entries = db.execute(
        select(
            StatusHistory.status_history_id,
            StatusHistory.old_status,
            StatusHistory.new_status,
            StatusHistory.changed_at,
        )
        .where(*filters)
        .order_by(
            StatusHistory.changed_at.desc(),
            StatusHistory.status_history_id.desc(),
        )
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).mappings().all()

    return {
        "data": entries,
        "pagination": {
            "page": page,
            "page_size": page_size,
            "total_items": total_items,
            "total_pages": (total_items + page_size - 1) // page_size,
        },
    }
