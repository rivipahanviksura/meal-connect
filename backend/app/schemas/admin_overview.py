
from datetime import datetime
from decimal import Decimal
from typing import Generic, Literal, Self, TypeVar

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    model_validator,
)

from app.db.models.donation import DonationStatus
from app.db.models.donation_request import RequestStatus
from app.db.models.organization import (
    OrganizationType,
    VerificationStatus,
)
from app.db.models.user import AccountStatus, UserRole

POSTGRES_MAX_OFFSET = (2**63) - 1

T = TypeVar("T")


# ==========================================================
# Common Pagination
# ==========================================================

class AdminPaginationQuery(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        str_strip_whitespace=True,
    )

    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=100)

    @model_validator(mode="after")
    def validate_pagination_offset(self) -> Self:
        offset = (self.page - 1) * self.page_size

        if offset > POSTGRES_MAX_OFFSET:
            raise ValueError(
                "The requested page exceeds the supported pagination range."
            )

        return self


class AdminPagination(BaseModel):
    page: int
    page_size: int
    total_items: int
    total_pages: int


class AdminListResponse(BaseModel, Generic[T]):
    data: list[T]
    pagination: AdminPagination


# ==========================================================
# Admin Dashboard Overview
# ==========================================================

class AdminUserStatistics(BaseModel):
    total: int = Field(ge=0)
    active: int = Field(ge=0)
    suspended: int = Field(ge=0)
    disabled: int = Field(ge=0)


class AdminOrganizationStatistics(BaseModel):
    total: int = Field(ge=0)
    draft: int = Field(ge=0)
    pending: int = Field(ge=0)
    approved: int = Field(ge=0)
    rejected: int = Field(ge=0)
    suspended: int = Field(ge=0)


class AdminDonationStatistics(BaseModel):
    total: int = Field(ge=0)
    draft: int = Field(ge=0)
    available: int = Field(ge=0)
    partially_allocated: int = Field(ge=0)
    fully_allocated: int = Field(ge=0)
    collected: int = Field(ge=0)
    expired: int = Field(ge=0)
    cancelled: int = Field(ge=0)


class AdminRequestStatistics(BaseModel):
    total: int = Field(ge=0)
    pending: int = Field(ge=0)
    approved: int = Field(ge=0)
    rejected: int = Field(ge=0)
    cancelled: int = Field(ge=0)
    fulfilled: int = Field(ge=0)


class AdminOverviewData(BaseModel):
    users: AdminUserStatistics
    organizations: AdminOrganizationStatistics
    donations: AdminDonationStatistics
    requests: AdminRequestStatistics
    generated_at: datetime


class AdminOverviewResponse(BaseModel):
    data: AdminOverviewData

# ==========================================================
# User Records
# ==========================================================

class AdminUserQuery(AdminPaginationQuery):
    search: str | None = Field(
        default=None,
        min_length=1,
        max_length=180,
    )

    role: UserRole | None = None

    account_status: AccountStatus | None = None


class AdminUserRecord(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    user_id: int
    first_name: str
    last_name: str
    email: str

    role: UserRole
    account_status: AccountStatus

    created_at: datetime
    updated_at: datetime


class AdminUserListResponse(
    AdminListResponse[AdminUserRecord]
):
    pass
# ==========================================================
# Organization Records
# ==========================================================

class AdminOrganizationQuery(AdminPaginationQuery):
    search: str | None = Field(
        default=None,
        min_length=1,
        max_length=180,
    )

    organization_type: OrganizationType | None = None

    verification_status: VerificationStatus | None = None

    is_draft: bool | None = None


class AdminOrganizationRecord(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    organization_id: int
    name: str
    organization_type: OrganizationType

    registration_number: str | None
    city: str

    verification_status: VerificationStatus
    is_draft: bool

    submitted_at: datetime | None
    created_at: datetime
    updated_at: datetime


class AdminOrganizationListResponse(
    AdminListResponse[AdminOrganizationRecord]
):
    pass


# ==========================================================
# Donation Records
# ==========================================================

class AdminDonationQuery(AdminPaginationQuery):
    search: str | None = Field(
        default=None,
        min_length=1,
        max_length=180,
    )

    status: DonationStatus | None = None

    organization_id: int | None = Field(
        default=None,
        gt=0,
        le=POSTGRES_MAX_OFFSET,
    )

    category: str | None = Field(
        default=None,
        min_length=1,
        max_length=100,
    )

    city: str | None = Field(
        default=None,
        min_length=1,
        max_length=120,
    )


class AdminDonationRecord(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    donation_id: int
    organization_id: int
    organization_name: str

    title: str
    category: str

    total_quantity: Decimal
    allocated_quantity: Decimal
    remaining_quantity: Decimal
    quantity_unit: str

    pickup_city: str
    available_from: datetime
    pickup_deadline: datetime

    status: DonationStatus

    created_at: datetime
    updated_at: datetime


class AdminDonationListResponse(
    AdminListResponse[AdminDonationRecord]
):
    pass


# ==========================================================
# Donation Request Records
# ==========================================================

class AdminRequestQuery(AdminPaginationQuery):
    search: str | None = Field(
        default=None,
        min_length=1,
        max_length=180,
    )

    status: RequestStatus | None = None

    donation_id: int | None = Field(
        default=None,
        gt=0,
        le=POSTGRES_MAX_OFFSET,
    )

    ngo_organization_id: int | None = Field(
        default=None,
        gt=0,
        le=POSTGRES_MAX_OFFSET,
    )


class AdminRequestRecord(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    request_id: int

    donation_id: int
    donation_title: str

    ngo_organization_id: int
    ngo_organization_name: str

    requested_quantity: Decimal
    quantity_unit: str

    status: RequestStatus

    created_at: datetime
    updated_at: datetime


class AdminRequestListResponse(
    AdminListResponse[AdminRequestRecord]
):
    pass


class AdminHistoryQuery(AdminPaginationQuery):
    entity_type: Literal[
        "user_account",
        "organization",
        "organization_document",
    ] | None = None


class AdminHistoryRecord(BaseModel):
    status_history_id: int
    entity_type: str
    entity_id: int
    old_status: str | None
    new_status: str
    changed_by_user_id: int
    changed_by_name: str
    change_reason: str | None
    changed_at: datetime


class AdminHistoryListResponse(
    AdminListResponse[AdminHistoryRecord]
):
    pass
