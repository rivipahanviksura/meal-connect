from types import SimpleNamespace
from unittest.mock import MagicMock

from fastapi.testclient import TestClient

from app.main import app
from app.api.dependencies import get_current_user
from app.db.session import get_db
from app.db.models.user import UserRole, AccountStatus
from app.db.models.organization import (
    OrganizationType,
    VerificationStatus,
    MembershipRole,
    MemberStatus,
)

from test_donation_listing_audit import make_donation


def test_api_records_authenticated_actor_and_timestamps():
    user = SimpleNamespace(
        user_id=55,
        role=UserRole.business_staff,
        account_status=AccountStatus.active,
    )

    organization = SimpleNamespace(
        organization_id=10,
        type=OrganizationType.restaurant,
        verification_status=VerificationStatus.approved,
    )

    membership = SimpleNamespace(
        membership_role=MembershipRole.staff,
        member_status=MemberStatus.active,
    )

    db = MagicMock()
    donation = make_donation()

    db.execute.return_value.all.return_value = [
        (membership, organization)
    ]

    db.scalar.return_value = donation

    def fake_get_db():
        yield db

    original_overrides = app.dependency_overrides.copy()

    app.dependency_overrides[get_current_user] = lambda: user
    app.dependency_overrides[get_db] = fake_get_db

    try:
        with TestClient(app) as client:
            response = client.patch(
                "/api/v1/donations/7",
                json={"title": "API Updated Listing"},
            )

            assert response.status_code == 200, response.text

            edit_history = db.add.call_args.args[0]

            assert edit_history.entity_id == 7
            assert edit_history.changed_by_user_id == 55
            assert edit_history.changed_at == donation.updated_at
            assert edit_history.change_reason == (
                "Listing updated: title"
            )

            db.scalar.side_effect = [
                donation, None, None
            ]

            response = client.post(
                "/api/v1/donations/7/cancel",
                json={"reason": "Food unavailable"},
            )

            assert response.status_code == 200, response.text

            cancel_history = db.add.call_args.args[0]

            assert cancel_history.changed_by_user_id == 55
            assert cancel_history.new_status == "cancelled"
            assert cancel_history.change_reason == "Food unavailable"
            assert cancel_history.changed_at == donation.updated_at

            assert db.add.call_count == 2

    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(original_overrides)
