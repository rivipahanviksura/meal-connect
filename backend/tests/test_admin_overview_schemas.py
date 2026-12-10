
import pytest
from pydantic import ValidationError

from app.schemas.admin_overview import (
    AdminPaginationQuery,
    AdminPagination,
    AdminOrganizationQuery,
    AdminDonationQuery,
    AdminRequestQuery,
    AdminUserStatistics,
    AdminOrganizationStatistics,
    AdminDonationStatistics,
    AdminRequestStatistics,
    AdminUserQuery,
    AdminUserRecord,
)

from app.db.models.organization import (
    OrganizationType,
    VerificationStatus,
)
from app.db.models.donation import DonationStatus
from app.db.models.donation_request import RequestStatus
from app.db.models.user import AccountStatus, UserRole
from datetime import datetime, timezone

# ==========================================================
# Pagination Validation
# ==========================================================

def test_default_pagination():
    query = AdminPaginationQuery()

    assert query.page == 1
    assert query.page_size == 20


@pytest.mark.parametrize(
    "page,page_size",
    [
        (1, 1),
        (1, 100),
        (2, 20),
        (100, 50),
    ],
)
def test_valid_pagination(page, page_size):
    query = AdminPaginationQuery(
        page=page,
        page_size=page_size,
    )

    assert query.page == page
    assert query.page_size == page_size


@pytest.mark.parametrize(
    "params",
    [
        {"page": 0},
        {"page": -1},
        {"page": "invalid"},
        {"page_size": 0},
        {"page_size": -1},
        {"page_size": 101},
        {"page_size": "invalid"},
    ],
)
def test_invalid_pagination(params):
    with pytest.raises(ValidationError):
        AdminPaginationQuery(**params)


def test_maximum_supported_pagination_offset():
    query = AdminPaginationQuery(
        page=2**63,
        page_size=1,
    )

    assert (
        (query.page - 1) * query.page_size
        == (2**63) - 1
    )


def test_pagination_offset_overflow():
    with pytest.raises(ValidationError):
        AdminPaginationQuery(
            page=2**63 + 1,
            page_size=1,
        )

# ==========================================================
# User Query Validation
# ==========================================================

def test_default_user_query():
    query = AdminUserQuery()

    assert query.search is None
    assert query.role is None
    assert query.account_status is None
    assert query.page == 1
    assert query.page_size == 20


@pytest.mark.parametrize(
    "role",
    list(UserRole),
)
def test_valid_user_roles(role):
    query = AdminUserQuery(role=role.value)

    assert query.role == role


@pytest.mark.parametrize(
    "status",
    list(AccountStatus),
)
def test_valid_user_account_statuses(status):
    query = AdminUserQuery(
        account_status=status.value
    )

    assert query.account_status == status


def test_valid_combined_user_filters():
    query = AdminUserQuery(
        search="Test User",
        role="business_staff",
        account_status="active",
        page=2,
        page_size=10,
    )

    assert query.search == "Test User"
    assert query.role == UserRole.business_staff
    assert query.account_status == AccountStatus.active
    assert query.page == 2
    assert query.page_size == 10


@pytest.mark.parametrize(
    "params",
    [
        {"role": "invalid"},
        {"role": ""},
        {"role": "super_admin"},
        {"account_status": "invalid"},
        {"account_status": ""},
        {"account_status": "deleted"},
        {"page": 0},
        {"page": -1},
        {"page_size": 0},
        {"page_size": 101},
        {"page": 2**63 + 1, "page_size": 1},
    ],
)
def test_invalid_user_filters(params):
    with pytest.raises(ValidationError):
        AdminUserQuery(**params)


# ==========================================================
# Organization Query Validation
# ==========================================================

@pytest.mark.parametrize(
    "organization_type",
    list(OrganizationType),
)
def test_valid_organization_types(organization_type):
    query = AdminOrganizationQuery(
        organization_type=organization_type.value
    )

    assert query.organization_type == organization_type


@pytest.mark.parametrize(
    "status",
    list(VerificationStatus),
)
def test_valid_organization_statuses(status):
    query = AdminOrganizationQuery(
        verification_status=status.value
    )

    assert query.verification_status == status


@pytest.mark.parametrize("is_draft", [True, False, None])
def test_organization_draft_filter(is_draft):
    query = AdminOrganizationQuery(is_draft=is_draft)

    assert query.is_draft is is_draft


@pytest.mark.parametrize(
    "params",
    [
        {"organization_type": "invalid"},
        {"verification_status": "invalid"},
        {"is_draft": "invalid"},
    ],
)
def test_invalid_organization_filters(params):
    with pytest.raises(ValidationError):
        AdminOrganizationQuery(**params)


# ==========================================================
# Donation Query Validation
# ==========================================================

@pytest.mark.parametrize(
    "status",
    list(DonationStatus),
)
def test_valid_donation_statuses(status):
    query = AdminDonationQuery(status=status.value)

    assert query.status == status


def test_valid_donation_filters():
    query = AdminDonationQuery(
        search="Surplus Food",
        status="available",
        organization_id=10,
        category="Prepared Food",
        city="Colombo",
        page=2,
        page_size=10,
    )

    assert query.search == "Surplus Food"
    assert query.status == DonationStatus.available
    assert query.organization_id == 10
    assert query.category == "Prepared Food"
    assert query.city == "Colombo"
    assert query.page == 2
    assert query.page_size == 10


@pytest.mark.parametrize(
    "params",
    [
        {"status": "invalid"},
        {"organization_id": 0},
        {"organization_id": -1},
        {"organization_id": 2**63},
        {"category": ""},
        {"category": "   "},
        {"category": "a" * 101},
        {"city": ""},
        {"city": "   "},
        {"city": "a" * 121},
    ],
)
def test_invalid_donation_filters(params):
    with pytest.raises(ValidationError):
        AdminDonationQuery(**params)


# ==========================================================
# Request Query Validation
# ==========================================================

@pytest.mark.parametrize(
    "status",
    list(RequestStatus),
)
def test_valid_request_statuses(status):
    query = AdminRequestQuery(status=status.value)

    assert query.status == status


def test_valid_request_filters():
    query = AdminRequestQuery(
        search="Community Foundation",
        status="pending",
        donation_id=10,
        ngo_organization_id=20,
        page=2,
        page_size=5,
    )

    assert query.search == "Community Foundation"
    assert query.status == RequestStatus.pending
    assert query.donation_id == 10
    assert query.ngo_organization_id == 20
    assert query.page == 2
    assert query.page_size == 5


@pytest.mark.parametrize(
    "params",
    [
        {"status": "invalid"},
        {"donation_id": 0},
        {"donation_id": -1},
        {"donation_id": 2**63},
        {"ngo_organization_id": 0},
        {"ngo_organization_id": -1},
        {"ngo_organization_id": 2**63},
    ],
)
def test_invalid_request_filters(params):
    with pytest.raises(ValidationError):
        AdminRequestQuery(**params)


# ==========================================================
# Shared Search Validation
# ==========================================================

QUERY_MODELS = [
    AdminUserQuery,
    AdminOrganizationQuery,
    AdminDonationQuery,
    AdminRequestQuery,
]


@pytest.mark.parametrize("schema", QUERY_MODELS)
def test_search_whitespace_normalization(schema):
    query = schema(search="   Meal Connect   ")

    assert query.search == "Meal Connect"


@pytest.mark.parametrize("schema", QUERY_MODELS)
def test_optional_search(schema):
    query = schema()

    assert query.search is None


@pytest.mark.parametrize("schema", QUERY_MODELS)
def test_maximum_search_length(schema):
    search = "a" * 180

    query = schema(search=search)

    assert query.search == search


@pytest.mark.parametrize("schema", QUERY_MODELS)
@pytest.mark.parametrize(
    "search",
    [
        "",
        "   ",
        "a" * 181,
    ],
)
def test_invalid_search(schema, search):
    with pytest.raises(ValidationError):
        schema(search=search)


# ==========================================================
# Unknown Query Parameter Protection
# ==========================================================

@pytest.mark.parametrize(
    "schema",
    [
        AdminPaginationQuery,
        AdminUserQuery,
        AdminOrganizationQuery,
        AdminDonationQuery,
        AdminRequestQuery,
    ],
)
def test_unknown_query_parameter_rejected(schema):
    with pytest.raises(ValidationError):
        schema(unknown_parameter="invalid")


# ==========================================================
# Response Schema Validation
# ==========================================================

def test_pagination_response():
    pagination = AdminPagination(
        page=2,
        page_size=20,
        total_items=45,
        total_pages=3,
    )

    assert pagination.model_dump() == {
        "page": 2,
        "page_size": 20,
        "total_items": 45,
        "total_pages": 3,
    }


def test_empty_pagination_response():
    pagination = AdminPagination(
        page=1,
        page_size=20,
        total_items=0,
        total_pages=0,
    )

    assert pagination.total_items == 0
    assert pagination.total_pages == 0


STATISTICS_MODELS = [
    AdminUserStatistics,
    AdminOrganizationStatistics,
    AdminDonationStatistics,
    AdminRequestStatistics,
]


@pytest.mark.parametrize("schema", STATISTICS_MODELS)
def test_zero_statistics_allowed(schema):
    values = {
        field: 0
        for field in schema.model_fields
    }

    result = schema(**values)

    assert all(
        value == 0
        for value in result.model_dump().values()
    )


@pytest.mark.parametrize("schema", STATISTICS_MODELS)
def test_negative_total_statistics_rejected(schema):
    values = {
        field: 0
        for field in schema.model_fields
    }

    values["total"] = -1

    with pytest.raises(ValidationError):
        schema(**values)


@pytest.mark.parametrize("schema", STATISTICS_MODELS)
def test_negative_status_statistics_rejected(schema):
    for field in schema.model_fields:
        if field == "total":
            continue

        values = {
            name: 0
            for name in schema.model_fields
        }

        values[field] = -1

        with pytest.raises(ValidationError):
            schema(**values)

def test_user_record_excludes_sensitive_fields():
    timestamp = datetime.now(timezone.utc)

    record = AdminUserRecord.model_validate({
        "user_id": 1,
        "first_name": "Test",
        "last_name": "User",
        "email": "test@example.com",
        "role": "business_staff",
        "account_status": "active",
        "created_at": timestamp,
        "updated_at": timestamp,
        "password_hash": "example-password-hash",
        "phone": "0700000000",
    })

    result = record.model_dump()

    assert set(result.keys()) == {
        "user_id",
        "first_name",
        "last_name",
        "email",
        "role",
        "account_status",
        "created_at",
        "updated_at",
    }

    assert "password_hash" not in result
    assert "phone" not in result
    assert result["user_id"] == 1
    assert result["role"] == UserRole.business_staff
    assert result["account_status"] == AccountStatus.active
