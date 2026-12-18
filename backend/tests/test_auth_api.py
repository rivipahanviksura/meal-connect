from types import SimpleNamespace

from fastapi import FastAPI
from fastapi.testclient import TestClient

import app.api.auth as auth_api
from app.api.auth import router
from app.db.models.user import UserRole, AccountStatus
from app.db.session import get_db
from app.services.auth import InvalidCredentialsError


app = FastAPI()
app.include_router(router)
app.dependency_overrides[get_db] = lambda: None

client = TestClient(app)


def create_user():
    return SimpleNamespace(
        user_id=1,
        first_name="Test",
        last_name="User",
        email="test@example.com",
        phone=None,
        role=UserRole.business_staff,
        account_status=AccountStatus.active,
    )


def test_login_success(monkeypatch):
    def mock_authenticate_user(db, email, password):
        return create_user()

    monkeypatch.setattr(auth_api, "authenticate_user", mock_authenticate_user)
    monkeypatch.setattr(auth_api, "create_access_token", lambda user_id: "test-access-token")

    response = client.post(
        "/auth/login",
        json={"email": "test@example.com", "password": "StrongPassword123"},
    )

    assert response.status_code == 200
    data = response.json()["data"]
    assert data["access_token"] == "test-access-token"
    assert data["token_type"] == "bearer"
    assert data["user"]["user_id"] == 1
    assert data["user"]["email"] == "test@example.com"
    assert "password_hash" not in data["user"]


def test_login_invalid_credentials(monkeypatch):
    def mock_authenticate_user(db, email, password):
        raise InvalidCredentialsError

    monkeypatch.setattr(auth_api, "authenticate_user", mock_authenticate_user)

    response = client.post(
        "/auth/login",
        json={"email": "test@example.com", "password": "WrongPassword123"},
    )

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "INVALID_CREDENTIALS"


def test_login_invalid_email_returns_422():
    response = client.post(
        "/auth/login",
        json={"email": "invalid-email", "password": "StrongPassword123"},
    )
    assert response.status_code == 422


def test_login_missing_password_returns_422():
    response = client.post(
        "/auth/login",
        json={"email": "test@example.com"},
    )
    assert response.status_code == 422


def test_login_extra_fields_are_rejected():
    response = client.post(
        "/auth/login",
        json={
            "email": "test@example.com",
            "password": "StrongPassword123",
            "role": "admin",
        },
    )
    assert response.status_code == 422



def test_registration_hashes_password_and_does_not_expose_hash(monkeypatch):
    captured = {}

    def mock_hash_password(password):
        captured["raw_password"] = password
        return "argon2$test-hash"

    def mock_create_user_record(db, user_data, hashed_password):
        captured["account_type"] = user_data.account_type
        captured["hashed_password"] = hashed_password
        return create_user()

    monkeypatch.setattr(auth_api, "hash_password", mock_hash_password)
    monkeypatch.setattr(auth_api, "create_user_record", mock_create_user_record)

    response = client.post(
        "/auth/register",
        json={
            "first_name": "Test",
            "last_name": "User",
            "email": "TEST@example.com",
            "password": "StrongPassword123",
            "account_type": "business",
        },
    )

    assert response.status_code == 201
    assert captured == {
        "raw_password": "StrongPassword123",
        "account_type": "business",
        "hashed_password": "argon2$test-hash",
    }
    data = response.json()["data"]
    assert data["role"] == "business_staff"
    assert "password_hash" not in data
    assert "password" not in data


def test_registration_rejects_client_supplied_privileged_role():
    response = client.post(
        "/auth/register",
        json={
            "first_name": "Test",
            "last_name": "User",
            "email": "test@example.com",
            "password": "StrongPassword123",
            "account_type": "business",
            "role": "admin",
        },
    )

    assert response.status_code == 422


def test_registration_rejects_admin_account_type():
    response = client.post(
        "/auth/register",
        json={
            "first_name": "Test",
            "last_name": "User",
            "email": "test@example.com",
            "password": "StrongPassword123",
            "account_type": "admin",
        },
    )

    assert response.status_code == 422


def test_registration_rejects_short_password():
    response = client.post(
        "/auth/register",
        json={
            "first_name": "Test",
            "last_name": "User",
            "email": "test@example.com",
            "password": "short",
            "account_type": "business",
        },
    )

    assert response.status_code == 422


def test_registration_duplicate_email_returns_conflict(monkeypatch):
    from app.services.user_service import DuplicateEmailError

    def mock_create_user_record(db, user_data, hashed_password):
        raise DuplicateEmailError()

    monkeypatch.setattr(auth_api, "hash_password", lambda password: "argon2$test-hash")
    monkeypatch.setattr(auth_api, "create_user_record", mock_create_user_record)

    response = client.post(
        "/auth/register",
        json={
            "first_name": "Test",
            "last_name": "User",
            "email": "test@example.com",
            "password": "StrongPassword123",
            "account_type": "ngo",
        },
    )

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "ALREADY_EXISTS"
