
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import get_engine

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
    AdminUserQuery,
)

from app.services.admin_overview_service import (
    get_admin_overview,
    list_admin_organizations,
    list_admin_donations,
    list_admin_requests,
    list_admin_users,
)


# ==========================================================
# PostgreSQL Test Database
# ==========================================================

@pytest.fixture
def postgres_db():
    assert settings.database_url is not None

    url = make_url(
        settings.database_url.get_secret_value()
    )

    assert url.get_backend_name() == "postgresql"
    assert url.database == "meal_connect_test"

    engine = get_engine()

    try:
        with engine.connect() as connection:

            assert connection.execute(
                text("SELECT current_database()")
            ).scalar_one() == "meal_connect_test"

            assert connection.execute(
                text("SELECT version_num FROM alembic_version")
            ).scalar_one() == "57cacefc56a2"

            connection.rollback()

            transaction = connection.begin()

            db = Session(
                bind=connection,
                join_transaction_mode="create_savepoint",
            )

            try:
                yield db
            finally:
                db.close()

                if transaction.is_active:
                    transaction.rollback()

    finally:
        engine.dispose()


# ==========================================================
# PostgreSQL Test Data Helpers
# ==========================================================

def create_user(db, role, status, prefix):
    user = User(
        first_name="MEAL143",
        last_name="QA",
        email=f"{prefix}-{uuid4().hex}@example.com",
        password_hash="integration-test-only",
        role=role,
        account_status=status,
    )

    db.add(user)
    db.flush()

    return user


def create_organization(
    db,
    name,
    organization_type,
    verification_status,
    now,
    is_draft=False,
):
    unique_id = uuid4().hex

    organization = Organization(
        name=name,
        type=organization_type,
        registration_number=f"QA-{unique_id}",
        contact_email=f"org-{unique_id}@example.com",
        contact_phone="0711234567",
        address_line="Test address",
        city="Colombo",
        district="Colombo",
        registration_authority="Test authority",
        representative_name="Test Representative",
        representative_designation="Manager",
        pickup_location="Test premises",
        operational_details={},
        verification_status=verification_status,
        submitted_at=None if is_draft else now,
        created_at=now,
        updated_at=now,
    )

    db.add(organization)
    db.flush()

    return organization


def create_donation(
    db,
    organization_id,
    user_id,
    title,
    now,
    status,
    total,
    allocated,
):
    donation = Donation(
        organization_id=organization_id,
        created_by_user_id=user_id,
        title=title,
        category="Prepared Food",
        description="MEAL-143 PostgreSQL integration test",
        total_quantity=Decimal(total),
        allocated_quantity=Decimal(allocated),
        quantity_unit="portions",
        allergen_info="None",
        storage_instructions="Keep refrigerated",
        prepared_at=now,
        available_from=now,
        pickup_deadline=now + timedelta(days=1),
        pickup_address="Test pickup address",
        pickup_city="Colombo",
        status=status,
        created_at=now,
        updated_at=now,
    )

    db.add(donation)
    db.flush()

    return donation


def create_request(
    db,
    donation_id,
    ngo_id,
    user_id,
    status,
    quantity,
    now,
):
    request = DonationRequest(
        donation_id=donation_id,
        ngo_organization_id=ngo_id,
        requested_by_user_id=user_id,
        requested_quantity=Decimal(quantity),
        status=status,
        created_at=now,
        updated_at=now,
    )

    db.add(request)
    db.flush()

    return request


# ==========================================================
# PostgreSQL Test Dataset
# ==========================================================

@pytest.fixture
def postgres_data(postgres_db):
    db = postgres_db

    baseline = get_admin_overview(db).data

    now = datetime.now(timezone.utc)
    prefix = f"MEAL143-{uuid4().hex[:12]}"

    restaurant_user = create_user(
        db,
        UserRole.business_staff,
        AccountStatus.active,
        prefix,
    )

    ngo_user = create_user(
        db,
        UserRole.ngo_staff,
        AccountStatus.active,
        prefix,
    )

    restaurant = create_organization(
        db,
        f"{prefix} Restaurant",
        OrganizationType.restaurant,
        VerificationStatus.approved,
        now,
    )

    ngo = create_organization(
        db,
        f"{prefix} Charity Foundation",
        OrganizationType.ngo,
        VerificationStatus.approved,
        now,
    )

    draft = create_organization(
        db,
        f"{prefix} Draft Bakery",
        OrganizationType.bakery,
        VerificationStatus.pending,
        now,
        is_draft=True,
    )

    donation_one = create_donation(
        db,
        restaurant.organization_id,
        restaurant_user.user_id,
        f"{prefix} Rice Meals",
        now,
        DonationStatus.available,
        "20.00",
        "0.00",
    )

    donation_two = create_donation(
        db,
        restaurant.organization_id,
        restaurant_user.user_id,
        f"{prefix} 100% Fresh Meals",
        now,
        DonationStatus.partially_allocated,
        "30.50",
        "10.25",
    )

    request_one = create_request(
        db,
        donation_one.donation_id,
        ngo.organization_id,
        ngo_user.user_id,
        RequestStatus.pending,
        "5.00",
        now,
    )

    request_two = create_request(
        db,
        donation_two.donation_id,
        ngo.organization_id,
        ngo_user.user_id,
        RequestStatus.approved,
        "10.25",
        now,
    )

    db.flush()

    return {
        "db": db,
        "baseline": baseline,
        "prefix": prefix,
        "restaurant": restaurant,
        "ngo": ngo,
        "draft": draft,
        "donation_one": donation_one,
        "donation_two": donation_two,
        "request_one": request_one,
        "request_two": request_two,
    }

# ==========================================================
# PostgreSQL User Listing Test Dataset
# ==========================================================

@pytest.fixture
def postgres_user_data(postgres_db):
    db = postgres_db
    prefix = f"MEAL143-USERS-{uuid4().hex[:12]}"
    now = datetime.now(timezone.utc)

    active_business = create_user(
        db,
        UserRole.business_staff,
        AccountStatus.active,
        prefix,
    )

    suspended_business = create_user(
        db,
        UserRole.business_staff,
        AccountStatus.suspended,
        prefix,
    )

    active_ngo = create_user(
        db,
        UserRole.ngo_staff,
        AccountStatus.active,
        prefix,
    )

    disabled_ngo = create_user(
        db,
        UserRole.ngo_staff,
        AccountStatus.disabled,
        prefix,
    )

    users = [
        active_business,
        suspended_business,
        active_ngo,
        disabled_ngo,
    ]

    for user in users:
        user.created_at = now
        user.updated_at = now

    active_business.phone = "0700000000"

    db.flush()

    return {
        "db": db,
        "prefix": prefix,
        "users": users,
        "active_business": active_business,
        "suspended_business": suspended_business,
        "active_ngo": active_ngo,
        "disabled_ngo": disabled_ngo,
    }


# ==========================================================
# Database Isolation
# ==========================================================

def test_postgresql_test_database(postgres_db):
    database = postgres_db.execute(
        text("SELECT current_database()")
    ).scalar_one()

    assert database == "meal_connect_test"


# ==========================================================
# Dashboard Statistics
# ==========================================================

def test_postgresql_dashboard_statistics(postgres_data):
    db = postgres_data["db"]
    baseline = postgres_data["baseline"]

    result = get_admin_overview(db).data

    assert result.users.total == baseline.users.total + 2
    assert result.users.active == baseline.users.active + 2

    assert (
        result.organizations.total
        == baseline.organizations.total + 3
    )

    assert (
        result.organizations.approved
        == baseline.organizations.approved + 2
    )

    assert (
        result.organizations.draft
        == baseline.organizations.draft + 1
    )

    assert (
        result.organizations.pending
        == baseline.organizations.pending
    )

    assert (
        result.donations.total
        == baseline.donations.total + 2
    )

    assert (
        result.donations.available
        == baseline.donations.available + 1
    )

    assert (
        result.donations.partially_allocated
        == baseline.donations.partially_allocated + 1
    )

    assert (
        result.requests.total
        == baseline.requests.total + 2
    )

    assert (
        result.requests.pending
        == baseline.requests.pending + 1
    )

    assert (
        result.requests.approved
        == baseline.requests.approved + 1
    )

# ==========================================================
# PostgreSQL User Listing Tests
# ==========================================================

@pytest.mark.parametrize(
    "filters,expected_keys",
    [
        (
            {},
            [
                "active_business",
                "suspended_business",
                "active_ngo",
                "disabled_ngo",
            ],
        ),
        (
            {"role": "business_staff"},
            [
                "active_business",
                "suspended_business",
            ],
        ),
        (
            {"role": "ngo_staff"},
            [
                "active_ngo",
                "disabled_ngo",
            ],
        ),
        (
            {"account_status": "active"},
            [
                "active_business",
                "active_ngo",
            ],
        ),
        (
            {"account_status": "suspended"},
            ["suspended_business"],
        ),
        (
            {"account_status": "disabled"},
            ["disabled_ngo"],
        ),
        (
            {
                "role": "business_staff",
                "account_status": "active",
            },
            ["active_business"],
        ),
        (
            {
                "role": "ngo_staff",
                "account_status": "disabled",
            },
            ["disabled_ngo"],
        ),
        (
            {
                "role": "admin",
                "account_status": "active",
            },
            [],
        ),
    ],
)
def test_postgresql_user_filters(
    postgres_user_data,
    filters,
    expected_keys,
):
    db = postgres_user_data["db"]

    expected_ids = sorted(
        [
            postgres_user_data[key].user_id
            for key in expected_keys
        ],
        reverse=True,
    )

    result = list_admin_users(
        db,
        AdminUserQuery(
            search=postgres_user_data["prefix"].lower(),
            **filters,
        ),
    )

    assert [
        record.user_id
        for record in result.data
    ] == expected_ids

    assert (
        result.pagination.total_items
        == len(expected_ids)
    )

def test_postgresql_user_pagination(postgres_user_data):
    db = postgres_user_data["db"]
    prefix = postgres_user_data["prefix"]

    expected_ids = sorted(
        [
            user.user_id
            for user in postgres_user_data["users"]
        ],
        reverse=True,
    )

    collected_ids = []

    for page in (1, 2):
        result = list_admin_users(
            db,
            AdminUserQuery(
                search=prefix,
                page=page,
                page_size=2,
            ),
        )

        assert result.pagination.page == page
        assert result.pagination.page_size == 2
        assert result.pagination.total_items == 4
        assert result.pagination.total_pages == 2
        assert len(result.data) == 2

        collected_ids.extend(
            record.user_id
            for record in result.data
        )

    assert collected_ids == expected_ids
    assert len(collected_ids) == len(set(collected_ids))


def test_postgresql_user_out_of_range_page(
    postgres_user_data,
):
    result = list_admin_users(
        postgres_user_data["db"],
        AdminUserQuery(
            search=postgres_user_data["prefix"],
            page=3,
            page_size=2,
        ),
    )

    assert result.data == []
    assert result.pagination.page == 3
    assert result.pagination.total_items == 4
    assert result.pagination.total_pages == 2


def test_postgresql_user_empty_search(postgres_db):
    result = list_admin_users(
        postgres_db,
        AdminUserQuery(
            search=f"nonexistent-{uuid4().hex}",
        ),
    )

    assert result.data == []
    assert result.pagination.total_items == 0
    assert result.pagination.total_pages == 0

def test_postgresql_user_response_privacy(
    postgres_user_data,
):
    user = postgres_user_data["active_business"]

    result = list_admin_users(
        postgres_user_data["db"],
        AdminUserQuery(search=user.email),
    )

    assert len(result.data) == 1

    record = result.data[0]

    assert record.user_id == user.user_id
    assert record.email == user.email
    assert record.role == UserRole.business_staff
    assert record.account_status == AccountStatus.active

    assert set(record.model_dump()) == {
        "user_id",
        "first_name",
        "last_name",
        "email",
        "role",
        "account_status",
        "created_at",
        "updated_at",
    }

    payload = result.model_dump_json()

    assert "password_hash" not in payload
    assert "integration-test-only" not in payload
    assert "phone" not in payload
    assert "0700000000" not in payload


@pytest.mark.parametrize("wildcard", ["%", "_"])
def test_postgresql_user_literal_wildcard_search(
    postgres_db,
    wildcard,
):
    prefix = f"MEAL143-{uuid4().hex[:12]}"

    matching_user = create_user(
        postgres_db,
        UserRole.business_staff,
        AccountStatus.active,
        f"{prefix}{wildcard}",
    )

    create_user(
        postgres_db,
        UserRole.business_staff,
        AccountStatus.active,
        f"{prefix}X",
    )

    result = list_admin_users(
        postgres_db,
        AdminUserQuery(
            search=f"{prefix}{wildcard}",
        ),
    )

    assert [
        record.user_id
        for record in result.data
    ] == [matching_user.user_id]

    assert result.pagination.total_items == 1


def test_postgresql_user_listing_transaction_rollback(
    postgres_db,
):
    prefix = f"MEAL143-ROLLBACK-{uuid4().hex[:12]}"

    user = create_user(
        postgres_db,
        UserRole.business_staff,
        AccountStatus.active,
        prefix,
    )

    user_id = user.user_id

    before = list_admin_users(
        postgres_db,
        AdminUserQuery(search=prefix),
    )

    assert [
        record.user_id
        for record in before.data
    ] == [user_id]

    postgres_db.rollback()

    after = list_admin_users(
        postgres_db,
        AdminUserQuery(search=prefix),
    )

    assert after.data == []
    assert after.pagination.total_items == 0


# ==========================================================
# Organization Tests
# ==========================================================

def test_postgresql_organization_draft_filter(postgres_data):
    result = list_admin_organizations(
        postgres_data["db"],
        AdminOrganizationQuery(
            search=postgres_data["prefix"],
            is_draft=True,
        ),
    )

    assert result.pagination.total_items == 1
    assert len(result.data) == 1

    record = result.data[0]

    assert (
        record.organization_id
        == postgres_data["draft"].organization_id
    )

    assert record.is_draft is True
    assert record.submitted_at is None


def test_postgresql_organization_combined_filters(postgres_data):
    result = list_admin_organizations(
        postgres_data["db"],
        AdminOrganizationQuery(
            search=postgres_data["prefix"].lower(),
            organization_type="ngo",
            verification_status="approved",
            is_draft=False,
        ),
    )

    assert result.pagination.total_items == 1

    assert [
        item.organization_id
        for item in result.data
    ] == [
        postgres_data["ngo"].organization_id
    ]


# ==========================================================
# Donation Tests
# ==========================================================

def test_postgresql_donation_search(postgres_data):
    result = list_admin_donations(
        postgres_data["db"],
        AdminDonationQuery(
            search=postgres_data["prefix"].lower(),
            organization_id=(
                postgres_data["restaurant"].organization_id
            ),
        ),
    )

    assert result.pagination.total_items == 2

    assert all(
        item.organization_name
        == postgres_data["restaurant"].name
        for item in result.data
    )


@pytest.mark.parametrize(
    "search,expected_count",
    [
        ("%", 1),
        ("_", 0),
    ],
)
def test_postgresql_literal_wildcard_search(
    postgres_data,
    search,
    expected_count,
):
    result = list_admin_donations(
        postgres_data["db"],
        AdminDonationQuery(
            search=search,
            organization_id=(
                postgres_data["restaurant"].organization_id
            ),
        ),
    )

    assert result.pagination.total_items == expected_count

    if expected_count == 1:
        assert (
            result.data[0].donation_id
            == postgres_data["donation_two"].donation_id
        )


def test_postgresql_decimal_quantity_calculation(postgres_data):
    result = list_admin_donations(
        postgres_data["db"],
        AdminDonationQuery(
            organization_id=(
                postgres_data["restaurant"].organization_id
            ),
            status="partially_allocated",
        ),
    )

    assert len(result.data) == 1

    record = result.data[0]

    assert record.total_quantity == Decimal("30.50")
    assert record.allocated_quantity == Decimal("10.25")
    assert record.remaining_quantity == Decimal("20.25")


# ==========================================================
# Request Tests
# ==========================================================

def test_postgresql_request_combined_filters(postgres_data):
    donation = postgres_data["donation_two"]
    ngo = postgres_data["ngo"]
    request = postgres_data["request_two"]

    result = list_admin_requests(
        postgres_data["db"],
        AdminRequestQuery(
            search=postgres_data["prefix"].lower(),
            status="approved",
            donation_id=donation.donation_id,
            ngo_organization_id=ngo.organization_id,
        ),
    )

    assert result.pagination.total_items == 1
    assert len(result.data) == 1

    record = result.data[0]

    assert record.request_id == request.request_id
    assert record.donation_title == donation.title
    assert record.ngo_organization_name == ngo.name
    assert record.requested_quantity == Decimal("10.25")
    assert record.quantity_unit == "portions"


# ==========================================================
# Deterministic Pagination
# ==========================================================

def test_postgresql_deterministic_pagination(postgres_data):
    db = postgres_data["db"]

    organization_id = (
        postgres_data["restaurant"].organization_id
    )

    expected_ids = sorted(
        [
            postgres_data["donation_one"].donation_id,
            postgres_data["donation_two"].donation_id,
        ],
        reverse=True,
    )

    collected_ids = []

    for page in (1, 2):
        result = list_admin_donations(
            db,
            AdminDonationQuery(
                organization_id=organization_id,
                page=page,
                page_size=1,
            ),
        )

        assert result.pagination.total_items == 2
        assert result.pagination.total_pages == 2
        assert len(result.data) == 1

        collected_ids.append(
            result.data[0].donation_id
        )

    assert collected_ids == expected_ids

    empty_page = list_admin_donations(
        db,
        AdminDonationQuery(
            organization_id=organization_id,
            page=3,
            page_size=1,
        ),
    )

    assert empty_page.data == []
    assert empty_page.pagination.total_items == 2
    assert empty_page.pagination.total_pages == 2


# ==========================================================
# Transaction Rollback Verification
# ==========================================================

def test_postgresql_transaction_rollback(postgres_db):
    db = postgres_db

    prefix = f"MEAL143-ROLLBACK-{uuid4().hex[:12]}"

    user = create_user(
        db,
        UserRole.business_staff,
        AccountStatus.active,
        prefix,
    )

    user_id = user.user_id

    assert db.get(User, user_id) is not None

    db.rollback()

    assert db.get(User, user_id) is None
