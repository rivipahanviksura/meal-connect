
from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.schemas.common import DatabaseText


class ApplicationDetails(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        str_strip_whitespace=True,
    )

    name: DatabaseText = Field(min_length=1, max_length=180)
    registration_number: DatabaseText | None = Field(
        default=None,
        min_length=1,
        max_length=100,
    )
    contact_email: Annotated[EmailStr, Field(max_length=255)]
    contact_phone: DatabaseText | None = Field(
        default=None,
        min_length=1,
        max_length=25,
    )
    address_line: DatabaseText = Field(min_length=1, max_length=255)
    city: DatabaseText = Field(min_length=1, max_length=120)
    district: DatabaseText | None = Field(
        default=None,
        min_length=1,
        max_length=120,
    )
    representative_name: DatabaseText = Field(min_length=1, max_length=180)
    representative_designation: DatabaseText | None = Field(
        default=None,
        min_length=1,
        max_length=100,
    )


class BusinessApplication(ApplicationDetails):
    organization_type: Literal["business"]
    business_subtype: Literal["restaurant", "bakery"]
    pickup_location: DatabaseText | None = Field(
        default=None,
        min_length=1,
        max_length=255,
    )


class NgoOperationalDetails(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        str_strip_whitespace=True,
    )

    operating_area: DatabaseText | None = Field(
        default=None,
        min_length=1,
        max_length=255,
    )
    distribution_area: DatabaseText | None = Field(
        default=None,
        min_length=1,
        max_length=255,
    )
    operational_capability: DatabaseText | None = Field(
        default=None,
        min_length=1,
        max_length=255,
    )


class NgoApplication(ApplicationDetails):
    organization_type: Literal["ngo"]
    registration_authority: DatabaseText | None = Field(
        default=None,
        min_length=1,
        max_length=180,
    )
    registration_date: date | None = None
    operational_details: NgoOperationalDetails | None = None

    @field_validator("registration_date")
    @classmethod
    def validate_registration_date(
        cls,
        value: date | None,
    ) -> date | None:
        if value is not None and value > date.today():
            raise ValueError(
                "Registration date cannot be in the future"
            )
        return value


ApplicationRequest = Annotated[
    BusinessApplication | NgoApplication,
    Field(discriminator="organization_type"),
]

class ApplicationSubmissionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ApplicationDraft(BaseModel):
    application_id: int
    organization_id: int
    status: Literal["draft"] = "draft"


class ApplicationCorrection(BaseModel):
    application_id: int
    organization_id: int
    status: Literal["rejected"] = "rejected"


class ApplicationCorrectionResponse(BaseModel):
    data: ApplicationCorrection


class ApplicationDraftResponse(BaseModel):
    data: ApplicationDraft


# MEAL-13: Supported organization verification documents.
DocumentType = Literal[
    "registration_certificate",
    "representative_authorization",
    "supporting_document",
    "food_premises_certificate",
    "trade_licence",
]


class ApplicationDocumentMetadata(BaseModel):
    document_id: int
    document_type: DocumentType
    original_filename: str
    content_type: str
    file_size_bytes: int


class OrganizationProfileDetails(BaseModel):
    organization_type: Literal["business", "ngo"]
    business_subtype: Literal["restaurant", "bakery"] | None = None

    name: str
    registration_number: str | None = None
    contact_email: str
    contact_phone: str | None = None
    address_line: str
    city: str
    district: str | None = None
    representative_name: str | None = None
    representative_designation: str | None = None

    pickup_location: str | None = None
    registration_authority: str | None = None
    registration_date: date | None = None
    operational_details: dict[str, str | None] | None = None


class ApplicationSummary(BaseModel):
    application_id: int
    organization_id: int
    name: str
    status: Literal[
        "draft",
        "pending_verification",
        "verified",
        "rejected",
        "suspended",
    ]
    review_note: str | None = None
    draft_details: ApplicationRequest | None = None
    organization_details: OrganizationProfileDetails | None = None
    documents: list[ApplicationDocumentMetadata] = Field(default_factory=list)


class ApplicationPagination(BaseModel):
    page: Literal[1] = 1
    page_size: Literal[20] = 20
    total_items: Literal[0, 1]
    total_pages: Literal[0, 1]


class ApplicationListResponse(BaseModel):
    data: list[ApplicationSummary]
    pagination: ApplicationPagination


class ApplicationDocument(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    document_id: int
    document_type: DocumentType
    content_type: str
    file_size_bytes: int


class ApplicationDocumentResponse(BaseModel):
    data: ApplicationDocument


class ApplicationSubmitted(BaseModel):
    application_id: int
    organization_id: int
    status: Literal["pending_verification"] = "pending_verification"


class ApplicationSubmittedResponse(BaseModel):
    data: ApplicationSubmitted
