from datetime import datetime, timezone
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import select, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import hash_password
from app.db.models.organization import (
    MemberStatus,
    MembershipRole,
    Organization,
    OrganizationMembership,
    OrganizationType,
    VerificationStatus,
)
from app.db.models.user import AccountStatus, User, UserRole
from app.db.session import get_db, get_engine
from app.main import app


TEST_KEY = "meal215-applicant-test-signing-key-0123456789"
TEST_PASSWORD = "ApplicantTestPassword123!"


@pytest.fixture
def db():
    assert settings.database_url is not None

    url = make_url(settings.database_url.get_secret_value())

    assert url.get_backend_name() == "postgresql"
    assert url.database == "meal_connect_test"
    assert url.host in {"localhost", "127.0.0.1", "::1"}

    engine = get_engine()

    try:
        with engine.connect() as connection:
            actual_database = connection.execute(
                text("SELECT current_database()")
            ).scalar_one()

            assert actual_database == "meal_connect_test"

            connection.rollback()
            transaction = connection.begin()

            session = Session(
                bind=connection,
                join_transaction_mode="create_savepoint",
            )

            try:
                yield session
            finally:
                session.close()
                transaction.rollback()
    finally:
        engine.dispose()


@pytest.fixture
def client(db, monkeypatch):
    monkeypatch.setattr(
        settings,
        "secret_key",
        SecretStr(TEST_KEY),
    )
    monkeypatch.setattr(settings, "jwt_algorithm", "HS256")
    monkeypatch.setattr(
        settings,
        "access_token_expire_minutes",
        15,
    )

    previous_overrides = app.dependency_overrides.copy()

    def override_db():
        yield db

    # Only the database dependency is replaced.
    # Login, password verification and JWT authentication remain real.
    app.dependency_overrides[get_db] = override_db

    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(previous_overrides)


def create_applicant(db, account_type, verification_status, member_status):
    unique_id = uuid4().hex

    role = (
        UserRole.business_staff
        if account_type == "business"
        else UserRole.ngo_staff
    )

    organization_type = (
        OrganizationType.restaurant
        if account_type == "business"
        else OrganizationType.ngo
    )

    user = User(
        first_name="QA",
        last_name="Applicant",
        email=f"meal215_{unique_id}@example.com",
        password_hash=hash_password(TEST_PASSWORD),
        role=role,
        account_status=AccountStatus.active,
    )
    db.add(user)
    db.flush()

    organization = Organization(
        name=f"Private Application {unique_id}",
        type=organization_type,
        registration_number=f"QA-{unique_id}",
        registration_authority="QA Test Authority",
        contact_email=f"org_{unique_id}@example.com",
        address_line="QA test address",
        city="Kurunegala",
        representative_name="QA Applicant",
        verification_status=verification_status,
        submitted_at=datetime.now(timezone.utc),
    )
    db.add(organization)
    db.flush()

    user_id = user.user_id
    organization_id = organization.organization_id
    email = user.email

    db.add(
        OrganizationMembership(
            organization_id=organization_id,
            user_id=user_id,
            membership_role=MembershipRole.owner,
            member_status=member_status,
        )
    )
    db.commit()

    return email, user_id, organization_id


def assert_no_secrets(response, stored_hash, token=None):
    assert TEST_PASSWORD not in response.text
    assert stored_hash not in response.text
    assert TEST_KEY not in response.text
    assert "password_hash" not in response.text

    if token is not None:
        assert token not in response.text


@pytest.mark.parametrize("account_type", ["business", "ngo"])
@pytest.mark.parametrize(
    "verification_status",
    [
        VerificationStatus.pending,
        VerificationStatus.rejected,
    ],
)
@pytest.mark.parametrize(
    "member_status",
    [
        MemberStatus.invited,
        MemberStatus.active,
    ],
)
def test_applicant_can_login_and_view_status_but_not_use_protected_api(
    db,
    client,
    account_type,
    verification_status,
    member_status,
):
    email, user_id, organization_id = create_applicant(
        db,
        account_type,
        verification_status,
        member_status,
    )

    stored_hash = db.get(User, user_id).password_hash

    # 1. Real login must work for active pending/rejected applicants.
    login = client.post(
        "/api/v1/auth/login",
        json={
            "email": email,
            "password": TEST_PASSWORD,
        },
    )

    assert login.status_code == 200, login.text

    login_data = login.json()["data"]
    token = login_data["access_token"]

    assert token
    assert login_data["token_type"] == "bearer"
    assert login_data["user"]["user_id"] == user_id
    assert_no_secrets(login, stored_hash)

    headers = {"Authorization": f"Bearer {token}"}

    # 2. Applicants must be able to view their own application.
    own_status = client.get(
        "/api/v1/organization-applications/me",
        headers=headers,
    )

    assert own_status.status_code == 200, own_status.text

    applications = own_status.json()["data"]

    assert len(applications) == 1
    assert applications[0]["organization_id"] == organization_id
    assert applications[0]["application_id"] == organization_id

    expected_status = (
        "pending_verification"
        if verification_status == VerificationStatus.pending
        else "rejected"
    )

    assert applications[0]["status"] == expected_status
    assert_no_secrets(own_status, stored_hash, token)

    # 3. Organization privileges must remain blocked.
    if account_type == "ngo":
        protected = client.get(
            "/api/v1/donations",
            headers=headers,
        )
    else:
        protected = client.patch(
            "/api/v1/donations/1",
            headers=headers,
            json={"title": "Unauthorized update"},
        )

    assert protected.status_code == 403, protected.text

    error = protected.json()["error"]

    assert error["code"] == "FORBIDDEN"
    assert isinstance(error["message"], str)
    assert error["message"]
    assert error["fields"] == []

    assert_no_secrets(protected, stored_hash, token)

APPLICATIONS = "/api/v1/organization-applications"
ADMIN_APPLICATIONS = "/api/v1/admin/organization-applications"


def register_and_sign_in(client, account_type):
    email = f"meal215-{uuid4().hex}@example.com"
    response = client.post(
        "/api/v1/auth/register",
        json={
            "first_name": "QA",
            "last_name": "Applicant",
            "email": email,
            "password": TEST_PASSWORD,
            "account_type": account_type,
        },
    )
    assert response.status_code == 201, response.text
    user_id = response.json()["data"]["user_id"]

    login = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": TEST_PASSWORD},
    )
    assert login.status_code == 200, login.status_code
    token = login.json()["data"]["access_token"]
    return user_id, {"Authorization": f"Bearer {token}"}


def organization_details(account_type):
    marker = uuid4().hex
    details = {
        "organization_type": account_type,
        "name": f"MEAL-215 {marker}",
        "registration_number": f"MEAL-215-{marker}",
        "contact_email": f"meal215-{marker}@example.com",
        "address_line": "12 QA Test Road",
        "city": "Colombo",
        "representative_name": "QA Representative",
    }
    if account_type == "business":
        details["business_subtype"] = "restaurant"
    else:
        details["registration_authority"] = "QA Test Authority"
        details["registration_date"] = "2020-01-01"
    return details


@pytest.mark.parametrize("account_type", ["business", "ngo"])
def test_second_account_cannot_claim_same_registered_organization(db, client, account_type):
    first_user, first_headers = register_and_sign_in(client, account_type)
    second_user, second_headers = register_and_sign_in(client, account_type)
    details = organization_details(account_type)

    created = client.post(APPLICATIONS, headers=first_headers, json=details)
    assert created.status_code == 201, created.text
    organization_id = created.json()["data"]["organization_id"]

    duplicate = client.post(APPLICATIONS, headers=second_headers, json=details)
    assert duplicate.status_code == 409, duplicate.text
    assert duplicate.json()["error"]["code"] == "ALREADY_EXISTS"
    assert duplicate.json()["error"]["message"] == "This registration number is already in use."

    assert db.scalars(
        select(Organization.organization_id).where(
            Organization.registration_number == details["registration_number"],
        )
    ).all() == [organization_id]
    assert db.scalars(
        select(OrganizationMembership.user_id).where(
            OrganizationMembership.organization_id == organization_id,
        )
    ).all() == [first_user]
    assert db.scalar(
        select(OrganizationMembership.user_id).where(
            OrganizationMembership.user_id == second_user,
        )
    ) is None


@pytest.mark.parametrize(
    ("account_type", "field", "value"),
    [
        ("business", "business_subtype", "unsupported-subtype"),
        ("business", "contact_email", "invalid-email"),
        ("ngo", "registration_date", "9999-12-31"),
        ("ngo", "contact_email", "invalid-email"),
    ],
)
def test_invalid_organization_details_do_not_create_application(client, account_type, field, value):
    _, headers = register_and_sign_in(client, account_type)
    details = organization_details(account_type)

    invalid = client.post(APPLICATIONS, headers=headers, json={**details, field: value})
    assert invalid.status_code == 422, invalid.text
    error = invalid.json()["error"]
    assert error["code"] == "VALIDATION_ERROR"
    assert any(item["field"].split(".")[-1] == field for item in error["fields"])

    own = client.get(f"{APPLICATIONS}/me", headers=headers)
    assert own.status_code == 200, own.text
    assert own.json()["data"] == []
    corrected = client.post(APPLICATIONS, headers=headers, json=details)
    assert corrected.status_code == 201, corrected.text


@pytest.mark.parametrize("account_type", ["business", "ngo"])
def test_private_verification_evidence_is_scoped_to_applicant(client, account_type):
    _, owner_headers = register_and_sign_in(client, account_type)
    _, other_headers = register_and_sign_in(client, account_type)
    owner_details = organization_details(account_type)
    owner = client.post(APPLICATIONS, headers=owner_headers, json=owner_details)
    assert owner.status_code == 201, owner.text
    owner_id = owner.json()["data"]["application_id"]

    other = client.post(APPLICATIONS, headers=other_headers, json=organization_details(account_type))
    assert other.status_code == 201, other.text
    other_id = other.json()["data"]["application_id"]

    filename = f"private-{uuid4().hex}.pdf"
    document = client.post(
        f"{APPLICATIONS}/{owner_id}/documents",
        headers=owner_headers,
        data={"document_type": "registration_certificate"},
        files={"file": (filename, b"%PDF-1.4\nQA private certificate", "application/pdf")},
    )
    assert document.status_code == 201, document.text
    document_id = document.json()["data"]["document_id"]
    owner_summary = client.get(f"{APPLICATIONS}/me", headers=owner_headers)
    assert owner_summary.status_code == 200, owner_summary.text
    assert any(item["original_filename"] == filename for item in owner_summary.json()["data"][0]["documents"])

    summary = client.get(f"{APPLICATIONS}/me", headers=other_headers)
    assert summary.status_code == 200, summary.text
    assert [item["application_id"] for item in summary.json()["data"]] == [other_id]
    assert filename not in summary.text
    assert owner_details["contact_email"] not in summary.text

    for path in (
        f"{ADMIN_APPLICATIONS}/{owner_id}",
        f"{ADMIN_APPLICATIONS}/{owner_id}/documents/{document_id}",
    ):
        denied = client.get(path, headers=other_headers)
        assert denied.status_code == 403, denied.status_code
        assert filename not in denied.text
        assert owner_details["contact_email"] not in denied.text
        assert b"QA private certificate" not in denied.content


@pytest.mark.parametrize("account_type", ["business", "ngo"])
def test_meal10_complete_registration_to_pending_verification_flow(
    db,
    client,
    account_type,
):
    """Exercise the integrated public signup -> login -> application workflow."""

    user_id, headers = register_and_sign_in(client, account_type)
    user = db.get(User, user_id)

    expected_role = (
        UserRole.business_staff
        if account_type == "business"
        else UserRole.ngo_staff
    )
    assert user is not None
    assert user.role == expected_role
    assert user.account_status == AccountStatus.active
    assert user.password_hash.startswith("$argon2id$")
    assert user.password_hash != TEST_PASSWORD

    # A registered account alone has no organization membership or privileges.
    assert db.scalar(
        select(OrganizationMembership.membership_id).where(
            OrganizationMembership.user_id == user_id,
        )
    ) is None

    initial_context = client.get("/api/v1/auth/me", headers=headers)
    assert initial_context.status_code == 200, initial_context.text
    assert initial_context.json()["data"]["organization_id"] is None
    assert initial_context.json()["data"]["can_access_organization_features"] is False

    # The authenticated account can create only the matching organization draft.
    details = organization_details(account_type)
    created = client.post(APPLICATIONS, headers=headers, json=details)
    assert created.status_code == 201, created.text
    created_data = created.json()["data"]
    application_id = created_data["application_id"]
    assert created_data["organization_id"] == application_id
    assert created_data["status"] == "draft"

    membership = db.scalar(
        select(OrganizationMembership).where(
            OrganizationMembership.user_id == user_id,
            OrganizationMembership.organization_id == application_id,
        )
    )
    assert membership is not None
    assert membership.membership_role == MembershipRole.owner
    assert membership.member_status == MemberStatus.invited

    draft_context = client.get("/api/v1/auth/me", headers=headers)
    assert draft_context.status_code == 200, draft_context.text
    assert draft_context.json()["data"]["application_status"] == "draft"
    assert draft_context.json()["data"]["can_access_organization_features"] is False

    # Upload the required evidence through the authenticated multipart API.
    required_documents = ["registration_certificate"]
    if account_type == "business":
        required_documents.extend(
            ["food_premises_certificate", "trade_licence"]
        )

    for document_type in required_documents:
        filename = f"meal10-{account_type}-{document_type}-{uuid4().hex}.pdf"
        uploaded = client.post(
            f"{APPLICATIONS}/{application_id}/documents",
            headers=headers,
            data={"document_type": document_type},
            files={
                "file": (
                    filename,
                    b"%PDF-1.4\nMEAL-10 integration evidence",
                    "application/pdf",
                )
            },
        )
        assert uploaded.status_code == 201, uploaded.text
        assert uploaded.json()["data"]["document_type"] == document_type
        assert "storage_key" not in uploaded.json()["data"]

    # Submission persists a reviewable application without promoting access.
    submitted = client.post(
        f"{APPLICATIONS}/{application_id}/submit",
        headers=headers,
        json={},
    )
    assert submitted.status_code == 200, submitted.text
    assert submitted.json()["data"]["status"] == "pending_verification"

    own_application = client.get(
        f"{APPLICATIONS}/me",
        headers=headers,
    )
    assert own_application.status_code == 200, own_application.text
    application = own_application.json()["data"][0]
    assert application["application_id"] == application_id
    assert application["organization_id"] == application_id
    assert application["status"] == "pending_verification"
    assert {
        document["document_type"]
        for document in application["documents"]
    } >= set(required_documents)

    pending_context = client.get("/api/v1/auth/me", headers=headers)
    assert pending_context.status_code == 200, pending_context.text
    assert pending_context.json()["data"]["application_status"] == "pending_verification"
    assert pending_context.json()["data"]["can_access_organization_features"] is False

    # Backend authorization remains authoritative while verification is pending.
    protected = (
        client.get("/api/v1/restaurant/dashboard", headers=headers)
        if account_type == "business"
        else client.get("/api/v1/donations", headers=headers)
    )
    assert protected.status_code == 403, protected.text
    assert protected.json()["error"]["code"] == "FORBIDDEN"

    # Neither registration nor application submission changes the server role.
    db.refresh(user)
    assert user.role == expected_role
    assert user.account_status == AccountStatus.active


@pytest.mark.parametrize(
    "extra_fields",
    [
        {"account_type": "volunteer"},
        {"account_type": "admin"},
        {"role": "admin"},
        {"account_status": "active"},
        {"organization_id": 123},
        {"membership_role": "owner"},
        {"verification_status": "approved"},
    ],
)
def test_meal10_public_registration_rejects_unsupported_or_privileged_fields(
    db,
    client,
    extra_fields,
):
    email = f"meal10-invalid-{uuid4().hex}@example.com"
    payload = {
        "first_name": "MEAL",
        "last_name": "Applicant",
        "email": email,
        "password": TEST_PASSWORD,
        "account_type": "business",
        **extra_fields,
    }

    response = client.post("/api/v1/auth/register", json=payload)

    assert response.status_code == 422, response.text
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"
    assert db.scalar(
        select(User.user_id).where(User.email == email)
    ) is None


def test_meal10_duplicate_registration_email_is_rejected_case_insensitively(
    db,
    client,
):
    email = f"meal10-duplicate-{uuid4().hex}@example.com"
    payload = {
        "first_name": "MEAL",
        "last_name": "Applicant",
        "email": email,
        "password": TEST_PASSWORD,
        "account_type": "ngo",
    }

    created = client.post("/api/v1/auth/register", json=payload)
    assert created.status_code == 201, created.text
    assert "password" not in created.text
    assert "password_hash" not in created.text

    duplicate = client.post(
        "/api/v1/auth/register",
        json={**payload, "email": email.upper()},
    )
    assert duplicate.status_code == 409, duplicate.text
    assert duplicate.json()["error"]["code"] == "ALREADY_EXISTS"
    assert db.scalar(
        select(User.user_id).where(User.email == email)
    ) == created.json()["data"]["user_id"]
