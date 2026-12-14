"""MEAL-172: local test database fixtures only."""

import json
import secrets
from uuid import uuid4

from sqlalchemy import text

from app.core.security import hash_password
from app.db.session import get_session_factory
from app.db.models.user import User, UserRole, AccountStatus
from app.db.models.organization import (
    Organization,
    OrganizationType,
    VerificationStatus,
    OrganizationMembership,
    MembershipRole,
    MemberStatus,
)


LOOPBACK = {"127.0.0.1", "::1"}


def main():
    run_id = uuid4().hex
    credentials = {}
    session_factory = get_session_factory()

    with session_factory() as session:
        connection_url = session.get_bind().url

        if (
            connection_url.get_backend_name() != "postgresql"
            or connection_url.host not in LOOPBACK | {"localhost"}
            or {"host", "hostaddr", "service", "dbname"}.intersection(connection_url.query)
            or connection_url.database != "meal_connect_test"
        ):
            raise RuntimeError(
                "Refused: use local PostgreSQL meal_connect_test only."
            )

        database_name, host = session.execute(
            text("SELECT current_database(), host(inet_server_addr())")
        ).one()

        if database_name != "meal_connect_test" or host not in LOOPBACK:
            raise RuntimeError("Expected the local test database; nothing created.")

        fixtures = [
            (
                "business",
                UserRole.business_staff,
                OrganizationType.restaurant,
                MembershipRole.owner,
            ),
            (
                "ngo",
                UserRole.ngo_staff,
                OrganizationType.ngo,
                MembershipRole.coordinator,
            ),
        ]

        for account_type, user_role, org_type, member_role in fixtures:
            email = f"qa172.{account_type}.{run_id}@example.com"
            password = secrets.token_urlsafe(32)

            user = User(
                first_name="QA172",
                last_name=account_type,
                email=email,
                password_hash=hash_password(password),
                role=user_role,
                account_status=AccountStatus.active,
            )
            session.add(user)
            session.flush()

            organization = Organization(
                name=f"QA172 {account_type} {run_id}",
                type=org_type,
                registration_number=f"QA172-{account_type}-{run_id}",
                contact_email=email,
                address_line="123 Fictional QA Road",
                city="Kurunegala",
                district="Kurunegala",
                verification_status=VerificationStatus.approved,
            )
            session.add(organization)
            session.flush()

            session.add(
                OrganizationMembership(
                    organization_id=organization.organization_id,
                    user_id=user.user_id,
                    membership_role=member_role,
                    member_status=MemberStatus.active,
                )
            )

            credentials[f"approved_{account_type}_email"] = email
            credentials[f"approved_{account_type}_password"] = password

        session.commit()

    print("\nCreated two approved TEST fixtures.")
    print("Copy these values into your LOCAL Postman environment.")
    print("Do not share this output or attach it to GitHub/Jira.\n")
    print(json.dumps(credentials, indent=2))


if __name__ == "__main__":
    main()
