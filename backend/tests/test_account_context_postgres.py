
from datetime import datetime, timezone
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
    OrganizationMembership,
    OrganizationType,
    VerificationStatus,
    MembershipRole,
    MemberStatus,
)

from app.services.account_context import get_account_context


@pytest.fixture
def postgres_context_db():
    assert settings.database_url is not None

    db_url = make_url(
        settings.database_url.get_secret_value()
    )

    # Never execute against the main database.
    assert db_url.database == "meal_connect_test"

    engine = get_engine()

    try:
        with engine.connect() as connection:
            database_name = connection.execute(
                text("SELECT current_database()")
            ).scalar_one()

            assert database_name == "meal_connect_test"

            connection.rollback()

            outer_transaction = connection.begin()

            db = Session(
                bind=connection,
                join_transaction_mode="create_savepoint",
            )

            try:
                yield db
            finally:
                db.close()

                if outer_transaction.is_active:
                    outer_transaction.rollback()

    finally:
        engine.dispose()


def create_user(
    db,
    role=UserRole.business_staff,
):
    unique_id = uuid4().hex

    user = User(
        first_name="Account Context",
        last_name="QA",
        email=f"context_{unique_id}@example.com",
        password_hash="integration-test-only",
        role=role,
        account_status=AccountStatus.active,
    )

    db.add(user)
    db.flush()

    return user


def create_organization(
    db,
    organization_type=OrganizationType.restaurant,
    verification_status=VerificationStatus.approved,
    submitted=True,
):
    unique_id = uuid4().hex

    organization = Organization(
        name=f"MEAL-227 QA {unique_id}",
        type=organization_type,
        contact_email=f"org_{unique_id}@example.com",
        address_line="Colombo",
        city="Colombo",
        verification_status=verification_status,
        submitted_at=(
            datetime.now(timezone.utc)
            if submitted else None
        ),
    )

    db.add(organization)
    db.flush()

    return organization


def create_membership(
    db,
    user,
    organization,
    member_status=MemberStatus.active,
    membership_role=MembershipRole.owner,
):
    membership = OrganizationMembership(
        user_id=user.user_id,
        organization_id=organization.organization_id,
        member_status=member_status,
        membership_role=membership_role,
    )

    db.add(membership)
    db.flush()

    return membership


@pytest.mark.parametrize(
    "role, organization_type",
    [
        (UserRole.business_staff, OrganizationType.restaurant),
        (UserRole.business_staff, OrganizationType.bakery),
        (UserRole.ngo_staff, OrganizationType.ngo),
    ],
)
def test_postgres_approved_organization(
    postgres_context_db,
    role,
    organization_type,
):
    db = postgres_context_db

    user = create_user(db, role)
    organization = create_organization(
        db,
        organization_type=organization_type,
    )

    create_membership(db, user, organization)

    db.expire_all()

    result = get_account_context(db, user)

    assert result.user_id == user.user_id
    assert result.organization_id == organization.organization_id
    assert result.organization_type == organization_type
    assert result.membership_active is True
    assert result.application_status == "verified"
    assert result.can_access_organization_features is True


@pytest.mark.parametrize(
    "verification_status, application_status",
    [
        (VerificationStatus.pending, "pending_verification"),
        (VerificationStatus.rejected, "rejected"),
        (VerificationStatus.suspended, "suspended"),
    ],
)
def test_postgres_unverified_organization(
    postgres_context_db,
    verification_status,
    application_status,
):
    db = postgres_context_db

    user = create_user(db)

    organization = create_organization(
        db,
        verification_status=verification_status,
    )

    create_membership(db, user, organization)

    result = get_account_context(db, user)

    assert result.application_status == application_status
    assert result.can_access_organization_features is False


def test_postgres_draft_application(postgres_context_db):
    db = postgres_context_db

    user = create_user(db)

    organization = create_organization(
        db,
        verification_status=VerificationStatus.pending,
        submitted=False,
    )

    create_membership(
        db,
        user,
        organization,
        member_status=MemberStatus.invited,
    )

    result = get_account_context(db, user)

    assert result.application_status == "draft"
    assert result.membership_active is False
    assert result.can_access_organization_features is False


def test_postgres_admin_without_organization(
    postgres_context_db,
):
    db = postgres_context_db

    user = create_user(db, UserRole.admin)

    result = get_account_context(db, user)

    assert result.role == "admin"
    assert result.is_active is True
    assert result.organization_id is None
    assert result.can_access_organization_features is False


def test_postgres_missing_membership(postgres_context_db):
    db = postgres_context_db

    user = create_user(db)

    result = get_account_context(db, user)

    assert result.organization_id is None
    assert result.membership_active is False
    assert result.can_access_organization_features is False


def test_postgres_removed_membership(postgres_context_db):
    db = postgres_context_db

    user = create_user(db)
    organization = create_organization(db)

    create_membership(
        db,
        user,
        organization,
        member_status=MemberStatus.removed,
    )

    result = get_account_context(db, user)

    assert result.membership_active is False
    assert result.can_access_organization_features is False


def test_postgres_invalid_membership_role(postgres_context_db):
    db = postgres_context_db

    user = create_user(db)
    organization = create_organization(db)

    create_membership(
        db,
        user,
        organization,
        membership_role=MembershipRole.collector,
    )

    result = get_account_context(db, user)

    assert result.membership_active is True
    assert result.can_access_organization_features is False


def test_postgres_organization_type_mismatch(
    postgres_context_db,
):
    db = postgres_context_db

    user = create_user(db, UserRole.ngo_staff)
    organization = create_organization(
        db,
        organization_type=OrganizationType.restaurant,
    )

    create_membership(db, user, organization)

    result = get_account_context(db, user)

    assert result.can_access_organization_features is False


def test_postgres_approval_updates_permissions(
    postgres_context_db,
):
    db = postgres_context_db

    user = create_user(db)

    organization = create_organization(
        db,
        verification_status=VerificationStatus.pending,
    )

    membership = create_membership(
        db,
        user,
        organization,
        member_status=MemberStatus.invited,
    )

    before = get_account_context(db, user)

    assert before.can_access_organization_features is False

    organization.verification_status = VerificationStatus.approved
    membership.member_status = MemberStatus.active

    db.flush()
    db.expire_all()

    after = get_account_context(db, user)

    assert after.application_status == "verified"
    assert after.can_access_organization_features is True


def test_postgres_suspension_revokes_permissions(
    postgres_context_db,
):
    db = postgres_context_db

    user = create_user(db)
    organization = create_organization(db)

    create_membership(db, user, organization)

    before = get_account_context(db, user)

    assert before.can_access_organization_features is True

    organization.verification_status = VerificationStatus.suspended

    db.flush()
    db.expire_all()

    after = get_account_context(db, user)

    assert after.application_status == "suspended"
    assert after.can_access_organization_features is False
