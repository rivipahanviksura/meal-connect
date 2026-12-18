from datetime import datetime, timezone
from decimal import Decimal
from typing import Literal, Self

from pydantic import (
    BaseModel,
    computed_field,
    ConfigDict,
    Field,
    field_serializer,
    model_validator,
)

from app.db.models.donation import DonationStatus
from app.schemas.donation import (
    DonationPagination,
    POSTGRES_MAX_OFFSET,
)


class RestaurantDonationQuery(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: DonationStatus | None = None
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=100)
    sort: Literal[
        "created_at", "-created_at", "pickup_deadline", "-pickup_deadline"
    ] = "-created_at"

    @model_validator(mode="after")
    def validate_pagination(self) -> Self:
        offset = (self.page - 1) * self.page_size

        if offset > POSTGRES_MAX_OFFSET:
            raise ValueError(
                "The requested pagination range is too large."
            )

        return self


class RestaurantDonationStatistics(BaseModel):
    total: int = Field(ge=0)
    active: int = Field(ge=0)
    draft: int = Field(ge=0)
    available: int = Field(ge=0)
    partially_allocated: int = Field(ge=0)
    fully_allocated: int = Field(ge=0)
    collected: int = Field(ge=0)
    expired: int = Field(ge=0)
    cancelled: int = Field(ge=0)


class RestaurantDashboardResponse(BaseModel):
    data: RestaurantDonationStatistics
    recent_donations: list["RestaurantDonationRecord"]


class RestaurantDonationRecord(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    donation_id: int
    organization_id: int
    title: str
    category: str
    total_quantity: Decimal
    allocated_quantity: Decimal
    quantity_unit: str
    status: DonationStatus
    pickup_deadline: datetime
    created_at: datetime
    updated_at: datetime

    @computed_field
    @property
    def remaining_quantity(self) -> Decimal:
        return self.total_quantity - self.allocated_quantity

    @field_serializer(
        "pickup_deadline",
        "created_at",
        "updated_at",
        when_used="json",
    )
    def serialize_utc(self, value: datetime) -> datetime:
        if value.utcoffset() is None:
            value = value.replace(tzinfo=timezone.utc)

        return value.astimezone(timezone.utc)


class RestaurantDonationListResponse(BaseModel):
    data: list[RestaurantDonationRecord]
    pagination: DonationPagination
