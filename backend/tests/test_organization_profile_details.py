from datetime import datetime, timezone
from unittest.mock import Mock

import pytest

from app.api import organization_application
from app.db.models.organization import (
    Organization,
    OrganizationType,
    VerificationStatus,
)


@pytest.mark.parametrize(
    "verification_status,submitted,expected_status",
    [
        (VerificationStatus.pending, False, "draft"),
        (VerificationStatus.pending, True, "pending_verification"),
        (VerificationStatus.approved, True, "verified"),
        (VerificationStatus.rejected, True, "rejected"),
        (VerificationStatus.suspended, True, "suspended"),
    ],
)
@pytest.mark.parametrize(
    "organization_type",
    [
        OrganizationType.restaurant,
        OrganizationType.bakery,
        OrganizationType.ngo,
    ],
)
def test_profile_details_available_for_all_statuses(
    monkeypatch,
    verification_status,
    submitted,
    expected_status,
    organization_type,
):
    monkeypatch.setattr(
        organization_application,
        "current_documents",
        lambda db, organization_id: {},
    )

    organization = Organization(
        organization_id=101,
        name="Test Organization",
        type=organization_type,
        contact_email="test@example.com",
        contact_phone="0771234567",
        address_line="Test Address",
        city="Colombo",
        representative_name="Test Representative",
        verification_status=verification_status,
        submitted_at=(
            datetime.now(timezone.utc)
            if submitted else None
        ),
    )

    db = Mock()
    db.scalar.return_value = (
        "Correct registration information"
    )

    result = organization_application.application_summary(
        db,
        organization,
    )

    assert result.status == expected_status
    assert result.organization_details is not None

    details = result.organization_details

    assert details.name == "Test Organization"
    assert details.contact_email == "test@example.com"
    assert details.contact_phone == "0771234567"
    assert details.address_line == "Test Address"
    assert details.city == "Colombo"
    assert details.representative_name == "Test Representative"

    if organization_type == OrganizationType.ngo:
        assert details.organization_type == "ngo"
        assert details.business_subtype is None
    else:
        assert details.organization_type == "business"
        assert details.business_subtype == organization_type.value

    # Preserve the existing draft API contract.
    if expected_status == "draft":
        assert result.draft_details is not None
    else:
        assert result.draft_details is None


def test_legacy_profile_with_missing_representative(
    monkeypatch,
):
    monkeypatch.setattr(
        organization_application,
        "current_documents",
        lambda db, organization_id: {},
    )

    organization = Organization(
        organization_id=102,
        name="Legacy Organization",
        type=OrganizationType.restaurant,
        contact_email="legacy@example.com",
        address_line="Legacy Address",
        city="Colombo",
        representative_name=None,
        verification_status=VerificationStatus.approved,
        submitted_at=datetime.now(timezone.utc),
    )

    result = organization_application.application_summary(
        Mock(),
        organization,
    )

    assert result.status == "verified"
    assert result.organization_details is not None
    assert result.organization_details.representative_name is None
    assert result.draft_details is None
