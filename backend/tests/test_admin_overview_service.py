
from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest
from sqlalchemy import create_engine
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.db.models.user import (
    User,
    UserRole,
    AccountStatus,
)
from app.db.models.organization import (
    Organization,
    OrganizationType,
    VerificationStatus,
)
from app.db.models.donation import (
    Donation,
    DonationStatus,
)
from app.db.models.donation_request import (
    DonationRequest,
    RequestStatus,
)

from app.schemas.admin_overview import (
    AdminOrganizationQuery,
    AdminDonationQuery,
    AdminRequestQuery,
)

from app.services.admin_overview_service import (
    build_pagination,
    get_admin_overview,
    get_user_statistics,
    get_organization_statistics,
    get_donation_statistics,
    get_request_statistics,
    list_admin_organizations,
    list_admin_donations,
    list_admin_requests,
)


NOW = datetime(2026, 12, 9, 10, 0, tzinfo=timezone.utc)


# ==========================================================
# Isolated Database
# ==========================================================

@compiles(JSONB, "sqlite")
def compile_jsonb_for_sqlite(element, compiler, **kwargs):
    return "JSON"


@pytest.fixture
def db():
    engine = create_engine(
        "sqlite://",
        poolclass=StaticPool,
        connect_args={"check_same_thread": False},
    )

    try:
        User.__table__.create(engine)
        Organization.__table__.create(engine)
        Donation.__table__.create(engine)
        DonationRequest.__table__.create(engine)

        with Session(engine) as session:
            yield session

    finally:
        engine.dispose()


# ==========================================================
# Test Data Helpers
# ==========================================================

def create_user(
    db,
    user_id,
    role=UserRole.business_staff,
    status=AccountStatus.active,
):
    user = User(
        user_id=user_id,
        first_name=f"Test{user_id}",
        last_name="User",
        email=f"meal143-user{user_id}@example.com",
        password_hash="test-only-placeholder",
        role=role,
        account_status=status,
        created_at=NOW,
        updated_at=NOW,
    )

    db.add(user)
    db.flush()

    return user


def create_organization(
    db,
    organization_id,
    name,
    organization_type,
    verification_status=VerificationStatus.approved,
    is_draft=False,
    city="Colombo",
):
    organization = Organization(
        organization_id=organization_id,
        name=name,
        type=organization_type,
        registration_number=f"MEAL143-REG-{organization_id}",
        contact_email=f"org{organization_id}@example.com",
        contact_phone="0711234567",
        address_line="Test address",
        city=city,
        district=city,
        registration_authority="Test authority",
        representative_name="Test Representative",
        representative_designation="Manager",
        pickup_location="Test premises",
        operational_details={},
        submitted_at=None if is_draft else NOW,
        verification_status=verification_status,
        created_at=NOW,
        updated_at=NOW,
    )

    db.add(organization)
    db.flush()

    return organization


def create_donation(
    db,
    donation_id,
    organization_id,
    title,
    status=DonationStatus.available,
    total="20.00",
    allocated="0.00",
    category="Prepared Food",
    city="Colombo",
):
    donation = Donation(
        donation_id=donation_id,
        organization_id=organization_id,
        created_by_user_id=2,
        title=title,
        category=category,
        description="MEAL-143 test donation",
        total_quantity=Decimal(total),
        allocated_quantity=Decimal(allocated),
        quantity_unit="portions",
        allergen_info="None",
        storage_instructions="Keep refrigerated",
        prepared_at=NOW,
        available_from=NOW,
        pickup_deadline=NOW + timedelta(days=1),
        pickup_address="Test pickup address",
        pickup_city=city,
        status=status,
        created_at=NOW,
        updated_at=NOW,
    )

    db.add(donation)
    db.flush()

    return donation


def create_request(
    db,
    request_id,
    donation_id,
    ngo_id,
    status=RequestStatus.pending,
    quantity="5.00",
):
    request = DonationRequest(
        request_id=request_id,
        donation_id=donation_id,
        ngo_organization_id=ngo_id,
        requested_by_user_id=3,
        requested_quantity=Decimal(quantity),
        status=status,
        created_at=NOW,
        updated_at=NOW,
    )

    db.add(request)
    db.flush()

    return request


# ==========================================================
# Populated Database Fixture
# ==========================================================

@pytest.fixture
def populated_db(db):
    create_user(db, 1, UserRole.admin)
    create_user(db, 2, UserRole.business_staff)
    create_user(db, 3, UserRole.ngo_staff)

    create_user(
        db, 4,
        UserRole.business_staff,
        AccountStatus.suspended,
    )

    create_user(
        db, 5,
        UserRole.ngo_staff,
        AccountStatus.disabled,
    )

    create_organization(
        db, 10, "Golden Restaurant",
        OrganizationType.restaurant,
    )

    create_organization(
        db, 20, "Fresh Bakery",
        OrganizationType.bakery,
        VerificationStatus.pending,
    )

    create_organization(
        db, 30, "Community Foundation",
        OrganizationType.ngo,
    )

    create_organization(
        db, 40, "Draft Restaurant",
        OrganizationType.restaurant,
        VerificationStatus.pending,
        is_draft=True,
    )

    create_organization(
        db, 50, "Helping Hands NGO",
        OrganizationType.ngo,
        VerificationStatus.rejected,
    )

    create_donation(
        db, 100, 10, "Rice and Curry",
    )

    create_donation(
        db, 200, 10, "Vegetable Meals",
        status=DonationStatus.partially_allocated,
        total="30.00",
        allocated="10.00",
    )

    create_donation(
        db, 300, 20, "Fresh Bread",
        status=DonationStatus.cancelled,
        category="Bakery Items",
        city="Panadura",
    )

    create_donation(
        db, 400, 20, "100% Fresh Cakes",
        status=DonationStatus.draft,
        category="Bakery Items",
        city="Panadura",
    )

    create_request(
        db, 1000, 100, 30,
        RequestStatus.pending,
    )

    create_request(
        db, 2000, 200, 30,
        RequestStatus.approved,
        quantity="10.00",
    )

    create_request(
        db, 3000, 100, 50,
        RequestStatus.cancelled,
    )

    db.commit()

    return db


# ==========================================================
# Pagination Helper Tests
# ==========================================================

@pytest.mark.parametrize(
    "total,page_size,expected_pages",
    [
        (0, 20, 0),
        (1, 20, 1),
        (20, 20, 1),
        (21, 20, 2),
        (100, 20, 5),
        (101, 20, 6),
    ],
)
def test_build_pagination(
    total,
    page_size,
    expected_pages,
):
    result = build_pagination(
        page=1,
        page_size=page_size,
        total_items=total,
    )

    assert result.page == 1
    assert result.page_size == page_size
    assert result.total_items == total
    assert result.total_pages == expected_pages


# ==========================================================
# Dashboard Statistics Tests
# ==========================================================

def test_empty_dashboard_statistics(db):
    result = get_admin_overview(db).data

    assert result.users.total == 0
    assert result.organizations.total == 0
    assert result.donations.total == 0
    assert result.requests.total == 0


def test_user_statistics(populated_db):
    result = get_user_statistics(populated_db)

    assert result.total == 5
    assert result.active == 3
    assert result.suspended == 1
    assert result.disabled == 1


def test_organization_statistics(populated_db):
    result = get_organization_statistics(populated_db)

    assert result.total == 5
    assert result.draft == 1
    assert result.pending == 1
    assert result.approved == 2
    assert result.rejected == 1
    assert result.suspended == 0


def test_donation_statistics(populated_db):
    result = get_donation_statistics(populated_db)

    assert result.total == 4
    assert result.available == 1
    assert result.partially_allocated == 1
    assert result.cancelled == 1
    assert result.draft == 1
    assert result.fully_allocated == 0
    assert result.collected == 0
    assert result.expired == 0


def test_request_statistics(populated_db):
    result = get_request_statistics(populated_db)

    assert result.total == 3
    assert result.pending == 1
    assert result.approved == 1
    assert result.cancelled == 1
    assert result.rejected == 0
    assert result.fulfilled == 0


def test_combined_dashboard_overview(populated_db):
    result = get_admin_overview(populated_db).data

    assert result.users.total == 5
    assert result.organizations.total == 5
    assert result.donations.total == 4
    assert result.requests.total == 3

    assert result.generated_at.tzinfo is not None
    assert result.generated_at.utcoffset() == timedelta(0)


# ==========================================================
# Organization Listing Tests
# ==========================================================

@pytest.mark.parametrize(
    "params,expected_ids",
    [
        ({}, [50, 40, 30, 20, 10]),

        (
            {"organization_type": "restaurant"},
            [40, 10],
        ),
        (
            {"organization_type": "ngo"},
            [50, 30],
        ),
        (
            {"verification_status": "approved"},
            [30, 10],
        ),
        (
            {"verification_status": "pending"},
            [20],
        ),
        (
            {"is_draft": True},
            [40],
        ),
        (
            {"is_draft": False},
            [50, 30, 20, 10],
        ),
        (
            {"search": "golden"},
            [10],
        ),
        (
            {"search": "meal143-reg-30"},
            [30],
        ),
        (
            {
                "organization_type": "ngo",
                "verification_status": "approved",
                "search": "community",
            },
            [30],
        ),
        (
            {
                "is_draft": True,
                "verification_status": "pending",
            },
            [],
        ),
        (
            {"search": "nonexistent"},
            [],
        ),
        (
            {"search": "%"},
            [],
        ),
    ],
)
def test_organization_filters(
    populated_db,
    params,
    expected_ids,
):
    result = list_admin_organizations(
        populated_db,
        AdminOrganizationQuery(**params),
    )

    assert [
        item.organization_id
        for item in result.data
    ] == expected_ids

    assert result.pagination.total_items == len(expected_ids)


def test_organization_pagination(populated_db):
    result = list_admin_organizations(
        populated_db,
        AdminOrganizationQuery(page=2, page_size=2),
    )

    assert [
        item.organization_id
        for item in result.data
    ] == [30, 20]

    assert result.pagination.total_items == 5
    assert result.pagination.total_pages == 3


# ==========================================================
# Donation Listing Tests
# ==========================================================

@pytest.mark.parametrize(
    "params,expected_ids",
    [
        ({}, [400, 300, 200, 100]),

        (
            {"status": "available"},
            [100],
        ),
        (
            {"status": "partially_allocated"},
            [200],
        ),
        (
            {"organization_id": 10},
            [200, 100],
        ),
        (
            {"category": "bakery items"},
            [400, 300],
        ),
        (
            {"city": "panadura"},
            [400, 300],
        ),
        (
            {"search": "rice"},
            [100],
        ),
        (
            {"search": "golden restaurant"},
            [200, 100],
        ),
        (
            {
                "organization_id": 20,
                "status": "cancelled",
                "category": "bakery items",
                "city": "panadura",
            },
            [300],
        ),
        (
            {"search": "%"},
            [400],
        ),
        (
            {"search": "_"},
            [],
        ),
        (
            {"search": "nonexistent"},
            [],
        ),
    ],
)
def test_donation_filters(
    populated_db,
    params,
    expected_ids,
):
    result = list_admin_donations(
        populated_db,
        AdminDonationQuery(**params),
    )

    assert [
        item.donation_id
        for item in result.data
    ] == expected_ids

    assert result.pagination.total_items == len(expected_ids)


def test_remaining_quantity_calculation(populated_db):
    result = list_admin_donations(
        populated_db,
        AdminDonationQuery(
            status=DonationStatus.partially_allocated
        ),
    )

    assert len(result.data) == 1

    donation = result.data[0]

    assert donation.total_quantity == Decimal("30.00")
    assert donation.allocated_quantity == Decimal("10.00")
    assert donation.remaining_quantity == Decimal("20.00")
    assert donation.organization_name == "Golden Restaurant"


def test_donation_pagination(populated_db):
    result = list_admin_donations(
        populated_db,
        AdminDonationQuery(page=2, page_size=2),
    )

    assert [
        item.donation_id
        for item in result.data
    ] == [200, 100]

    assert result.pagination.total_items == 4
    assert result.pagination.total_pages == 2


# ==========================================================
# Donation Request Listing Tests
# ==========================================================

@pytest.mark.parametrize(
    "params,expected_ids",
    [
        ({}, [3000, 2000, 1000]),

        (
            {"status": "pending"},
            [1000],
        ),
        (
            {"status": "approved"},
            [2000],
        ),
        (
            {"status": "cancelled"},
            [3000],
        ),
        (
            {"donation_id": 100},
            [3000, 1000],
        ),
        (
            {"ngo_organization_id": 30},
            [2000, 1000],
        ),
        (
            {"search": "rice"},
            [3000, 1000],
        ),
        (
            {"search": "community foundation"},
            [2000, 1000],
        ),
        (
            {
                "ngo_organization_id": 30,
                "donation_id": 200,
                "status": "approved",
            },
            [2000],
        ),
        (
            {"search": "nonexistent"},
            [],
        ),
        (
            {"search": "%"},
            [],
        ),
    ],
)
def test_request_filters(
    populated_db,
    params,
    expected_ids,
):
    result = list_admin_requests(
        populated_db,
        AdminRequestQuery(**params),
    )

    assert [
        item.request_id
        for item in result.data
    ] == expected_ids

    assert result.pagination.total_items == len(expected_ids)


def test_request_joined_fields(populated_db):
    result = list_admin_requests(
        populated_db,
        AdminRequestQuery(
            donation_id=200,
            status=RequestStatus.approved,
        ),
    )

    assert len(result.data) == 1

    request = result.data[0]

    assert request.request_id == 2000
    assert request.donation_title == "Vegetable Meals"
    assert request.ngo_organization_name == "Community Foundation"
    assert request.requested_quantity == Decimal("10.00")
    assert request.quantity_unit == "portions"


def test_request_pagination(populated_db):
    result = list_admin_requests(
        populated_db,
        AdminRequestQuery(page=2, page_size=2),
    )

    assert [
        item.request_id
        for item in result.data
    ] == [1000]

    assert result.pagination.total_items == 3
    assert result.pagination.total_pages == 2


# ==========================================================
# Shared Out-of-Range Pagination Tests
# ==========================================================

@pytest.mark.parametrize(
    "service,schema,total",
    [
        (list_admin_organizations, AdminOrganizationQuery, 5),
        (list_admin_donations, AdminDonationQuery, 4),
        (list_admin_requests, AdminRequestQuery, 3),
    ],
)
def test_page_beyond_last_page(
    populated_db,
    service,
    schema,
    total,
):
    result = service(
        populated_db,
        schema(page=100, page_size=2),
    )

    assert result.data == []
    assert result.pagination.page == 100
    assert result.pagination.total_items == total
    assert result.pagination.total_pages == (total + 1) // 2
