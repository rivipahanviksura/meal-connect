"""MEAL-22: incoming requests for the authenticated donor business."""

from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query
from sqlalchemy.orm import Session

from app.api.dependencies import get_active_user
from app.api.donation_edit_cancel import get_business_organization
from app.db.models.donation_request import RequestStatus
from app.db.models.organization import Organization
from app.db.models.user import User
from app.db.session import get_db
from app.schemas.request_decisions import DecisionInput, DecisionResponse, RequestPage
from app.services.request_decisions import decide, incoming_requests

router = APIRouter(tags=["Donation requests"])
Business = Annotated[Organization, Depends(get_business_organization)]
Actor = Annotated[User, Depends(get_active_user)]
Database = Annotated[Session, Depends(get_db)]
ResourceId = Annotated[int, Path(gt=0, le=2**63 - 1)]


@router.get("/donations/{donation_id}/requests", response_model=RequestPage)
def list_incoming(
    donation_id: ResourceId,
    business: Business,
    db: Database,
    status: RequestStatus | None = None,
    page: int = Query(1, ge=1, le=2**31 - 1),
    page_size: int = Query(20, ge=1, le=100),
):
    return incoming_requests(
        db, business.organization_id, donation_id, status, page, page_size
    )


@router.post("/requests/{request_id}/approve", response_model=DecisionResponse)
def approve(
    request_id: ResourceId,
    business: Business,
    actor: Actor,
    db: Database,
    body: DecisionInput | None = None,
):
    return decide(
        db,
        business.organization_id,
        actor.user_id,
        request_id,
        RequestStatus.approved,
        body.decision_note if body else None,
    )


@router.post("/requests/{request_id}/reject", response_model=DecisionResponse)
def reject(
    request_id: ResourceId,
    business: Business,
    actor: Actor,
    db: Database,
    body: DecisionInput | None = None,
):
    return decide(
        db,
        business.organization_id,
        actor.user_id,
        request_id,
        RequestStatus.rejected,
        body.decision_note if body else None,
    )
