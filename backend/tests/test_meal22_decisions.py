"""MEAL-22. Set MEAL22_POSTGRES=1 with DATABASE_URL pointing to a test DB.

Each integration case creates its own schema. No rows in public are modified.
"""

import os
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from threading import Barrier
from uuid import uuid4

import jwt
import pytest
from app.core.config import settings
from app.core.security import create_access_token
from app.api.router import api_router
from app.core.exception_handlers import APIException, register_exception_handlers
from app.core.timezone import utc_now
from app.db.base import Base
from app.db.models.donation import Donation, DonationStatus
from app.db.models.donation_request import DonationRequest, RequestStatus
from app.db.models.organization import Organization, OrganizationMembership
from app.db.models.pickup import Pickup
from app.db.models.status_history import StatusHistory
from app.db.models.user import User
from app.db.session import get_db, get_engine
from app.schemas.request_decisions import DecisionInput
from app.services import request_decisions as service
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import SecretStr, ValidationError
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.schema import CreateSchema, DropSchema


@pytest.mark.parametrize(
    "field", ["approved_quantity", "status", "reviewed_by_user_id"]
)
def test_server_controls_decision(field):
    with pytest.raises(ValidationError):
        DecisionInput.model_validate({field: 1})


@pytest.mark.parametrize("note", [None, "", "  ", "x" * 500, "  Collection approved  ", "අනුමතයි"])
def test_valid_decision_note(note):
    expected = note.strip() if note is not None else None
    assert DecisionInput(decision_note=note).decision_note == expected


@pytest.mark.parametrize(
    "note", ["x" * 501, "\x00", "bad\x07note", "\nleading", "trailing\t", "\x7f", "\x85", "\ud800"]
)
def test_invalid_decision_note(note):
    with pytest.raises(ValidationError) as exc:
        DecisionInput(decision_note=note)
    assert exc.value.errors()[0]["loc"] == ("decision_note",)


@pytest.fixture
def engine():
    if os.getenv("MEAL22_POSTGRES") != "1":
        pytest.skip("Set MEAL22_POSTGRES=1 for isolated PostgreSQL tests")
    base = get_engine()
    assert base.dialect.name == "postgresql" and "test" in base.url.database.lower()
    schema = "meal22_" + uuid4().hex
    isolated = create_engine(
        base.url, connect_args={"options": f"-csearch_path={schema}"}
    )
    with base.begin() as conn:
        conn.execute(CreateSchema(schema))
    try:
        Base.metadata.create_all(isolated)
        with Session(isolated) as db:
            for i, kind in enumerate(("restaurant", "ngo", "bakery"), 1):
                email = f"user{i}@example.org"
                db.add(
                    User(
                        user_id=i,
                        first_name="QA",
                        last_name="Test",
                        email=email,
                        password_hash="unused",
                        role="ngo_staff" if i == 2 else "business_staff",
                    )
                )
                db.add(
                    Organization(
                        organization_id=i,
                        name=f"Org {i}",
                        type=kind,
                        contact_email=email,
                        address_line="Test",
                        city="Colombo",
                        verification_status="approved",
                    )
                )
            db.flush()
            for i in range(1, 4):
                db.add(
                    OrganizationMembership(
                        organization_id=i, user_id=i, membership_role="owner"
                    )
                )
            now = utc_now()
            db.add(
                Donation(
                    donation_id=1,
                    organization_id=1,
                    created_by_user_id=1,
                    title="Food",
                    category="Bread",
                    total_quantity=10,
                    quantity_unit="kg",
                    available_from=now - timedelta(hours=2),
                    pickup_deadline=now + timedelta(hours=1),
                    pickup_address="Test",
                    pickup_city="Colombo",
                    status="available",
                )
            )
            db.flush()
            for i, amount in enumerate(("6.25", "6.25", "3.75"), 1):
                db.add(
                    DonationRequest(
                        request_id=i,
                        donation_id=1,
                        ngo_organization_id=2,
                        requested_by_user_id=2,
                        requested_quantity=Decimal(amount),
                    )
                )
            db.commit()
        yield isolated
    finally:
        isolated.dispose()
        with base.begin() as conn:
            conn.execute(DropSchema(schema, cascade=True))
        base.dispose()


TEST_KEY = "meal22-test-only-signing-key-0123456789abcdef"
OTHER_KEY = "meal22-different-signing-key-0123456789abcdef"


def auth_headers(actor):
    return {"Authorization": f"Bearer {create_access_token(actor)}"}


@pytest.fixture
def client(engine, monkeypatch):
    monkeypatch.setattr(settings, "secret_key", SecretStr(TEST_KEY))
    monkeypatch.setattr(settings, "jwt_algorithm", "HS256")
    monkeypatch.setattr(settings, "access_token_expire_minutes", 15)
    app = FastAPI()
    register_exception_handlers(app)
    app.include_router(api_router)

    def session():
        with Session(engine, autoflush=False) as db:
            yield db

    # Override only storage. Real JWT decoding and all production
    # account/membership/role checks run on every HTTP request.
    app.dependency_overrides[get_db] = session
    with TestClient(app, headers=auth_headers(1)) as browser:
        yield browser


LIST = "/api/v1/donations/1/requests"
APPROVE = "/api/v1/requests/1/approve"
REJECT = "/api/v1/requests/1/reject"


def test_review_and_reject(client, engine):
    page = client.get(LIST + "?page=2&page_size=1&status=pending").json()
    assert page["pagination"] == {
        "page": 2,
        "page_size": 1,
        "total_items": 3,
        "total_pages": 3,
    }
    assert page["data"][0]["request_id"] == 2
    assert client.get(LIST + "?page_size=101").status_code == 422
    assert client.post(APPROVE, json={"approved_quantity": 2}).status_code == 422
    result = client.post(REJECT, json={"decision_note": " Unable to supply "}).json()[
        "data"
    ]
    assert (
        result["status"] == "rejected" and result["decision_note"] == "Unable to supply"
    )
    assert client.get(LIST + "?status=rejected").json()["data"] == [result]
    for endpoint in (APPROVE, REJECT):
        assert (
            client.post(endpoint).json()["error"]["code"] == "INVALID_STATE_TRANSITION"
        )
    with Session(engine) as db:
        assert db.get(Donation, 1).allocated_quantity == 0
        assert db.scalar(select(Pickup)) is None
        assert db.scalars(select(StatusHistory)).one().new_status == "rejected"


@pytest.mark.parametrize("actor,code", [(2, 403), (3, 404)])
def test_other_organizations(client, actor, code):
    assert client.get(LIST, headers=auth_headers(actor)).status_code == code
    for endpoint in (APPROVE, REJECT):
        response = client.post(endpoint, headers=auth_headers(actor))
        assert response.status_code == code
        assert response.json()["error"]["code"] == ("FORBIDDEN" if code == 403 else "NOT_FOUND")


def test_allocate_exactly_once(client, engine):
    assert client.post(APPROVE).json()["data"]["requested_quantity"] == 6.25
    assert client.post(APPROVE).json()["error"]["code"] == "INVALID_STATE_TRANSITION"
    assert client.post(REJECT).status_code == 409
    with Session(engine) as db:
        assert db.get(Donation, 1).status == DonationStatus.partially_allocated
        assert db.get(DonationRequest, 1).reviewed_by_user_id == 1
        assert db.scalars(select(Pickup)).one().pin_verifier is None
        assert set(db.scalars(select(StatusHistory.entity_type))) == {
            "donation",
            "donation_request",
            "pickup",
        }
    assert client.post("/api/v1/requests/3/approve").status_code == 200
    with Session(engine) as db:
        donation = db.get(Donation, 1)
        assert donation.status == DonationStatus.fully_allocated
        assert donation.allocated_quantity == 10


@pytest.mark.parametrize(
    "case,code",
    [
        ("expired", "DONATION_EXPIRED"),
        ("future", "INVALID_STATE_TRANSITION"),
        ("cancelled", "INVALID_STATE_TRANSITION"),
        ("suspended", "INVALID_STATE_TRANSITION"),
    ],
)
def test_blocked_approval(client, engine, case, code):
    with Session(engine) as db:
        donation = db.get(Donation, 1)
        if case == "expired":
            donation.pickup_deadline = utc_now()
        elif case == "future":
            donation.available_from = utc_now() + timedelta(minutes=10)
        elif case == "cancelled":
            donation.status = DonationStatus.cancelled
        else:
            db.get(Organization, 2).verification_status = "suspended"
        db.commit()
    response = client.post(APPROVE)
    assert response.status_code == 409 and response.json()["error"]["code"] == code
    with Session(engine) as db:
        assert db.get(DonationRequest, 1).status == RequestStatus.pending
        assert db.get(Donation, 1).allocated_quantity == 0
        assert db.scalar(select(StatusHistory)) is None


def test_rollback_after_flush(engine, monkeypatch):
    original = service.record_status_change

    def fail(db, **kwargs):
        if kwargs["entity_type"] == "pickup":
            raise RuntimeError("injected history failure")
        return original(db, **kwargs)

    monkeypatch.setattr(service, "record_status_change", fail)
    with Session(engine) as db:
        with pytest.raises(RuntimeError, match="injected"):
            service.decide(db, 1, 1, 1, RequestStatus.approved, None)
        assert db.get(DonationRequest, 1).status == RequestStatus.pending
        assert db.get(Donation, 1).allocated_quantity == 0
        assert db.scalar(select(Pickup)) is None
        assert db.scalar(select(StatusHistory)) is None


def test_competing_approvals(engine):
    start = Barrier(2)

    def attempt(request_id):
        with Session(engine) as db:
            stock = db.get(Donation, 1)
            assert stock.allocated_quantity == 0
            start.wait(timeout=10)
            try:
                return service.decide(
                    db, 1, 1, request_id, RequestStatus.approved, None
                ).data.status.value
            except APIException as error:
                assert error.status_code == 409
                return error.code

    with ThreadPoolExecutor(max_workers=2) as workers:
        assert set(workers.map(attempt, (1, 2))) == {"approved", "QUANTITY_CONFLICT"}
    with Session(engine) as db:
        assert db.get(Donation, 1).allocated_quantity == Decimal("6.25")
        assert len(db.scalars(select(Pickup)).all()) == 1


def test_revoked_membership_after_authentication(engine):
    with Session(engine) as db:
        member = db.scalar(
            select(OrganizationMembership).where(OrganizationMembership.user_id == 1)
        )
        member.member_status = "removed"
        db.commit()
        with pytest.raises(APIException) as denied:
            service.decide(db, 1, 1, 1, RequestStatus.approved, None)
        assert denied.value.status_code == 403
        assert db.get(DonationRequest, 1).status == RequestStatus.pending
        assert db.get(Donation, 1).allocated_quantity == 0


def test_signed_out():
    app = FastAPI()
    register_exception_handlers(app)
    app.include_router(api_router)
    app.dependency_overrides[get_db] = lambda: None
    with TestClient(app) as browser:
        assert browser.get(LIST).status_code == 401
        assert browser.post(APPROVE).status_code == 401
        assert browser.post(REJECT).status_code == 401


def assert_no_decision(engine):
    with Session(engine) as db:
        request = db.get(DonationRequest, 1)
        assert request.status == RequestStatus.pending
        assert request.decision_note is None
        assert request.reviewed_by_user_id is None
        assert request.reviewed_at is None
        assert db.get(Donation, 1).allocated_quantity == 0
        assert db.scalar(select(Pickup)) is None
        assert db.scalar(select(StatusHistory)) is None


def assert_denied_on_all_routes(client, engine, headers, status, code):
    for method, path in (("GET", LIST), ("POST", APPROVE), ("POST", REJECT)):
        response = client.request(method, path, headers=headers)
        assert response.status_code == status
        assert response.json()["error"]["code"] == code
    assert_no_decision(engine)


@pytest.mark.parametrize("case", ["expired", "wrong_signature", "malformed", "unknown_user", "missing_exp", "missing_sub"])
def test_jwt_invalid_credentials(client, engine, case):
    payload = {"sub": "1", "exp": datetime.now(timezone.utc) + timedelta(minutes=5)}
    key = TEST_KEY
    if case == "expired":
        payload["exp"] = datetime.now(timezone.utc) - timedelta(minutes=5)
    elif case == "wrong_signature":
        key = OTHER_KEY
    elif case == "unknown_user":
        payload["sub"] = "999"
    elif case == "missing_exp":
        del payload["exp"]
    elif case == "missing_sub":
        del payload["sub"]
    token = "not-a-jwt" if case == "malformed" else jwt.encode(payload, key, algorithm="HS256")
    assert_denied_on_all_routes(
        client, engine, {"Authorization": f"Bearer {token}"}, 401, "AUTH_REQUIRED"
    )


@pytest.mark.parametrize(
    "case", ["disabled", "suspended_account", "unapproved_org", "removed_membership", "invited_membership", "invalid_membership_role", "admin", "volunteer"]
)
def test_jwt_cannot_bypass_current_permissions(client, engine, case):
    headers = auth_headers(1)
    with Session(engine) as db:
        user = db.get(User, 1)
        org = db.get(Organization, 1)
        member = db.scalar(
            select(OrganizationMembership).where(OrganizationMembership.user_id == 1)
        )
        if case == "disabled":
            user.account_status = "disabled"
        elif case == "suspended_account":
            user.account_status = "suspended"
        elif case == "unapproved_org":
            org.verification_status = "pending"
        elif case == "removed_membership":
            member.member_status = "removed"
        elif case == "invited_membership":
            member.member_status = "invited"
        elif case == "invalid_membership_role":
            member.membership_role = "collector"
        else:
            user.role = case
        db.commit()
    assert_denied_on_all_routes(client, engine, headers, 403, "FORBIDDEN")


@pytest.mark.parametrize("actor, status, code", [(2, 403, "FORBIDDEN"), (3, 404, "NOT_FOUND")])
def test_jwt_cross_organization_decision_leaves_state_unchanged(client, engine, actor, status, code):
    assert_denied_on_all_routes(client, engine, auth_headers(actor), status, code)


@pytest.mark.parametrize("endpoint", [APPROVE, REJECT])
@pytest.mark.parametrize("note", ["x" * 501, "bad\x00note", "\ninvalid"])
def test_invalid_note_http_validation_leaves_state_unchanged(client, engine, endpoint, note):
    response = client.post(endpoint, json={"decision_note": note})
    assert response.status_code == 422
    error = response.json()["error"]
    assert error["code"] == "VALIDATION_ERROR"
    assert any(field["field"] == "decision_note" for field in error["fields"])
    assert_no_decision(engine)
