
from datetime import datetime, timezone
from unittest.mock import MagicMock

import pytest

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


def make_user(
    role=UserRole.business_staff,
    status=AccountStatus.active,
):
    return User(
        user_id=1,
        role=role,
        account_status=status,
    )


def make_organization(
    organization_type=OrganizationType.restaurant,
    verification_status=VerificationStatus.approved,
    submitted=True,
):
    return Organization(
        organization_id=10,
        type=organization_type,
        verification_status=verification_status,
        submitted_at=(
            datetime.now(timezone.utc)
            if submitted else None
        ),
    )


def make_membership(
    member_status=MemberStatus.active,
    membership_role=MembershipRole.owner,
):
    return OrganizationMembership(
        user_id=1,
        organization_id=10,
        member_status=member_status,
        membership_role=membership_role,
    )


def make_db(rows):
    db = MagicMock()

    active_rows = [
        (membership, organization)
        for membership, organization in rows
        if membership.member_status == MemberStatus.active
    ]

    db.execute.return_value.all.side_effect = [
        rows,
        active_rows,
    ]

    return db


@pytest.mark.parametrize(
    "role, organization_type",
    [
        (UserRole.business_staff, OrganizationType.restaurant),
        (UserRole.business_staff, OrganizationType.bakery),
        (UserRole.ngo_staff, OrganizationType.ngo),
    ],
)
def test_approved_organization_access(role, organization_type):
    user = make_user(role=role)
    organization = make_organization(
        organization_type=organization_type
    )
    membership = make_membership()

    db = make_db([(membership, organization)])

    result = get_account_context(db, user)

    assert result.user_id == 1
    assert result.role == role.value
    assert result.is_active is True
    assert result.organization_id == 10
    assert result.membership_active is True
    assert result.verification_status == VerificationStatus.approved
    assert result.application_status == "verified"
    assert result.can_access_organization_features is True


@pytest.mark.parametrize(
    "verification_status, expected_application_status",
    [
        (
            VerificationStatus.pending,
            "pending_verification",
        ),
        (
            VerificationStatus.rejected,
            "rejected",
        ),
        (
            VerificationStatus.suspended,
            "suspended",
        ),
    ],
)
def test_unverified_organization_is_restricted(
    verification_status,
    expected_application_status,
):
    user = make_user()
    organization = make_organization(
        verification_status=verification_status
    )
    membership = make_membership()

    db = make_db([(membership, organization)])

    result = get_account_context(db, user)

    assert result.is_active is True
    assert result.application_status == expected_application_status
    assert result.can_access_organization_features is False


def test_draft_application_is_restricted():
    user = make_user()
    organization = make_organization(
        verification_status=VerificationStatus.pending,
        submitted=False,
    )
    membership = make_membership(
        member_status=MemberStatus.invited
    )

    db = make_db([(membership, organization)])

    result = get_account_context(db, user)

    assert result.application_status == "draft"
    assert result.membership_active is False
    assert result.can_access_organization_features is False


def test_admin_does_not_require_organization():
    user = make_user(role=UserRole.admin)
    db = MagicMock()

    result = get_account_context(db, user)

    assert result.role == "admin"
    assert result.is_active is True
    assert result.organization_id is None
    assert result.membership_active is False
    assert result.can_access_organization_features is False

    db.execute.assert_not_called()


def test_missing_membership_is_restricted():
    user = make_user()
    db = make_db([])

    result = get_account_context(db, user)

    assert result.organization_id is None
    assert result.membership_active is False
    assert result.can_access_organization_features is False


@pytest.mark.parametrize(
    "member_status",
    [
        MemberStatus.invited,
        MemberStatus.removed,
    ],
)
def test_inactive_membership_is_restricted(member_status):
    user = make_user()
    organization = make_organization()
    membership = make_membership(
        member_status=member_status
    )

    db = make_db([(membership, organization)])

    result = get_account_context(db, user)

    assert result.membership_active is False
    assert result.can_access_organization_features is False


@pytest.mark.parametrize(
    "role, organization_type",
    [
        (UserRole.business_staff, OrganizationType.ngo),
        (UserRole.ngo_staff, OrganizationType.restaurant),
        (UserRole.ngo_staff, OrganizationType.bakery),
    ],
)
def test_organization_type_mismatch_is_restricted(
    role,
    organization_type,
):
    user = make_user(role=role)
    organization = make_organization(
        organization_type=organization_type
    )
    membership = make_membership()

    db = make_db([(membership, organization)])

    result = get_account_context(db, user)

    assert result.can_access_organization_features is False


@pytest.mark.parametrize(
    "role, organization_type, membership_role",
    [
        (
            UserRole.business_staff,
            OrganizationType.restaurant,
            MembershipRole.collector,
        ),
        (
            UserRole.business_staff,
            OrganizationType.restaurant,
            MembershipRole.coordinator,
        ),
        (
            UserRole.ngo_staff,
            OrganizationType.ngo,
            MembershipRole.collector,
        ),
    ],
)
def test_invalid_membership_role_is_restricted(
    role,
    organization_type,
    membership_role,
):
    user = make_user(role=role)
    organization = make_organization(
        organization_type=organization_type
    )
    membership = make_membership(
        membership_role=membership_role
    )

    db = make_db([(membership, organization)])

    result = get_account_context(db, user)

    assert result.membership_active is True
    assert result.can_access_organization_features is False


def test_ngo_coordinator_is_allowed():
    user = make_user(role=UserRole.ngo_staff)
    organization = make_organization(
        organization_type=OrganizationType.ngo
    )
    membership = make_membership(
        membership_role=MembershipRole.coordinator
    )

    db = make_db([(membership, organization)])

    result = get_account_context(db, user)

    assert result.can_access_organization_features is True


def test_ambiguous_memberships_are_restricted():
    user = make_user()
    organization = make_organization()
    membership = make_membership()

    db = make_db([
        (membership, organization),
        (membership, organization),
    ])

    result = get_account_context(db, user)

    assert result.organization_id is None
    assert result.can_access_organization_features is False


@pytest.mark.parametrize(
    "account_status",
    [
        status for status in AccountStatus
        if status != AccountStatus.active
    ],
)
def test_inactive_account_is_restricted(account_status):
    user = make_user(status=account_status)
    db = MagicMock()

    result = get_account_context(db, user)

    assert result.is_active is False
    assert result.can_access_organization_features is False

    db.execute.assert_not_called()
