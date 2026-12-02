
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_organization
from app.core.exception_handlers import APIException

from app.db.models.organization import (
    Organization,
    OrganizationMembership,
    MemberStatus,
    VerificationStatus,
)
from app.db.models.user import (
    User,
    UserRole,
    AccountStatus,
)

from app.schemas.user import AccountContextData


def get_account_context(
    db: Session,
    user: User,
) -> AccountContextData:
    """Resolve the authenticated user's current account context."""

    context = AccountContextData(
        user_id=user.user_id,
        role=user.role.value,
        account_status=user.account_status,
        is_active=user.account_status == AccountStatus.active,
    )

    # Inactive accounts must never receive protected permissions.
    if not context.is_active:
        return context

    # Admin accounts do not require organization membership.
    if user.role == UserRole.admin:
        return context

    # Only supported organization account roles are eligible.
    if user.role not in (
        UserRole.business_staff,
        UserRole.ngo_staff,
    ):
        return context

    statement = (
        select(OrganizationMembership, Organization)
        .join(
            Organization,
            Organization.organization_id
            == OrganizationMembership.organization_id,
        )
        .where(
            OrganizationMembership.user_id == user.user_id,
        )
    )

    results = db.execute(statement).all()

    # Missing or ambiguous membership must not grant access.
    if len(results) != 1:
        return context

    membership, organization = results[0]

    context.organization_id = organization.organization_id
    context.organization_type = organization.type
    context.membership_status = membership.member_status
    context.membership_role = membership.membership_role

    context.membership_active = (
        membership.member_status == MemberStatus.active
    )

    context.verification_status = (
        organization.verification_status
    )

    # Application workflow status is separate from verification status.
    if organization.submitted_at is None:
        context.application_status = "draft"
    else:
        application_statuses = {
            VerificationStatus.pending: "pending_verification",
            VerificationStatus.approved: "verified",
            VerificationStatus.rejected: "rejected",
            VerificationStatus.suspended: "suspended",
        }

        context.application_status = application_statuses[
            organization.verification_status
        ]

    # Reuse the existing backend authorization policy.
    # Do not independently grant permissions based only on
    # application or membership status.
    try:
        authorized_organization = get_current_organization(
            current_user=user,
            db=db,
        )
    except APIException as exc:
        if exc.status_code != 403:
            raise

        return context

    context.can_access_organization_features = (
        authorized_organization.organization_id
        == organization.organization_id
    )

    return context
