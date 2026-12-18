"""Business-facing views of NGO requests. Never accept an allocation from the client."""

from datetime import datetime
from unicodedata import category

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.timezone import to_utc
from app.db.models.donation_request import RequestStatus


class DecisionInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    decision_note: str | None = Field(default=None, max_length=500)

    @field_validator("decision_note", mode="before")
    @classmethod
    def reject_invalid_note_characters(cls, value):
        # Check before whitespace normalization so invalid controls cannot
        # disappear during stripping. Preserve ordinary multilingual text.
        if isinstance(value, str) and any(
            category(char) in {"Cc", "Cs"} for char in value
        ):
            raise ValueError("Decision note must not contain control or surrogate characters.")
        return value


class RequestView(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    request_id: int
    donation_id: int
    ngo_organization_id: int
    requested_quantity: float
    request_note: str | None
    status: RequestStatus
    created_at: datetime
    decision_note: str | None
    reviewed_at: datetime | None

    @field_validator("created_at", "reviewed_at")
    @classmethod
    def normalize_timestamp(cls, value: datetime | None) -> datetime | None:
        return (
            to_utc(value, field_name="request timestamp") if value is not None else None
        )


class DecisionResponse(BaseModel):
    data: RequestView


class Pagination(BaseModel):
    page: int
    page_size: int
    total_items: int
    total_pages: int


class RequestPage(BaseModel):
    data: list[RequestView]
    pagination: Pagination
