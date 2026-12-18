from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.models.donation import Donation, DonationStatus
from app.schemas.donation import DonationPagination

from app.schemas.restaurant_dashboard import (
    RestaurantDonationQuery,
    RestaurantDonationStatistics,
    RestaurantDashboardResponse,
    RestaurantDonationRecord,
    RestaurantDonationListResponse,
)


def get_restaurant_dashboard(
    db: Session,
    *,
    organization_id: int,
) -> RestaurantDashboardResponse:
    statement = (
        select(
            Donation.status,
            func.count(Donation.donation_id),
        )
        .where(Donation.organization_id == organization_id)
        .group_by(Donation.status)
    )

    counts = dict(db.execute(statement).all())

    recent_statement = (
        select(Donation)
        .where(Donation.organization_id == organization_id)
        .order_by(Donation.created_at.desc(), Donation.donation_id.desc())
        .limit(5)
    )
    recent_donations = [
        RestaurantDonationRecord.model_validate(donation)
        for donation in db.scalars(recent_statement)
    ]

    return RestaurantDashboardResponse(
        data=RestaurantDonationStatistics(
            total=sum(counts.values()),
            active=sum(
                counts.get(status, 0)
                for status in (
                    DonationStatus.available,
                    DonationStatus.partially_allocated,
                    DonationStatus.fully_allocated,
                )
            ),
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
        ),
        recent_donations=recent_donations,
    )


def list_restaurant_donations(
    db: Session,
    *,
    organization_id: int,
    filters: RestaurantDonationQuery,
) -> RestaurantDonationListResponse:
    conditions = [
        Donation.organization_id == organization_id,
    ]

    if filters.status is not None:
        conditions.append(Donation.status == filters.status)

    total_items = db.scalar(
        select(func.count(Donation.donation_id))
        .where(*conditions)
    ) or 0

    offset = (filters.page - 1) * filters.page_size

    sort_column = {
        "created_at": Donation.created_at,
        "pickup_deadline": Donation.pickup_deadline,
    }[filters.sort.lstrip("-")]
    sort_expression = (
        sort_column.desc() if filters.sort.startswith("-") else sort_column.asc()
    )

    statement = (
        select(Donation)
        .where(*conditions)
        .order_by(sort_expression, Donation.donation_id.desc())
        .offset(offset)
        .limit(filters.page_size)
    )

    items = (
        [
            RestaurantDonationRecord.model_validate(donation)
            for donation in db.scalars(statement)
        ]
        if offset < total_items
        else []
    )

    return RestaurantDonationListResponse(
        data=items,
        pagination=DonationPagination(
            page=filters.page,
            page_size=filters.page_size,
            total_items=total_items,
            total_pages=(
                total_items + filters.page_size - 1
            ) // filters.page_size,
        ),
    )
