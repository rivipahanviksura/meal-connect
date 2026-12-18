"""MEAL-218: database-safe admin verification and moderation inputs."""

from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.api import admin_verification
from app.api.dependencies import get_current_user
from app.db.models.user import AccountStatus, UserRole
from app.db.session import get_db
from app.main import app
from app.schemas.admin_account import AdminAccountStatusUpdate
from app.schemas.admin_verification import (
    AdminApproveRequest,
    AdminCorrectionRequest,
    AdminDecisionRequest,
    AdminDocumentReviewRequest,
    AdminRejectRequest,
)


SCHEMA_CASES = [
    (AdminApproveRequest, "comment", {}),
    (AdminRejectRequest, "reason", {}),
    (AdminCorrectionRequest, "reason", {}),
    (AdminDecisionRequest, "review_note", {"decision": "approved"}),
    (AdminDocumentReviewRequest, "review_note", {"decision": "rejected"}),
    (AdminAccountStatusUpdate, "reason", {"account_status": "suspended"}),
]


@pytest.mark.parametrize(("schema", "field", "fixed"), SCHEMA_CASES)
@pytest.mark.parametrize("value", ["\x00Valid review note", "Valid\x00 review note", "Valid review note\x00"])
def test_admin_schema_rejects_null_character(schema, field, fixed, value):
    with pytest.raises(ValidationError) as caught:
        schema.model_validate({**fixed, field: value})

    assert any(error["loc"] == (field,) for error in caught.value.errors())


@pytest.mark.parametrize(("schema", "field", "fixed"), SCHEMA_CASES)
@pytest.mark.parametrize("value", ["a" * 10, "a" * 2000, "  සාක්ෂි පරීක්ෂා කරන ලදී.  "])
def test_admin_schema_preserves_valid_text_and_length_boundaries(schema, field, fixed, value):
    data = schema.model_validate({**fixed, field: value})
    assert getattr(data, field) == value.strip()


@pytest.mark.parametrize(("schema", "field", "fixed"), SCHEMA_CASES)
def test_admin_schema_rejects_text_over_existing_maximum(schema, field, fixed):
    with pytest.raises(ValidationError):
        schema.model_validate({**fixed, field: "a" * 2001})


@pytest.mark.parametrize(("schema", "field", "fixed"), SCHEMA_CASES[1:])
@pytest.mark.parametrize("value", ["", "   ", "a" * 9])
def test_required_admin_text_keeps_existing_minimum(schema, field, fixed, value):
    with pytest.raises(ValidationError):
        schema.model_validate({**fixed, field: value})


def test_optional_approval_comment_preserves_existing_contract():
    assert AdminApproveRequest().comment is None
    assert AdminApproveRequest(comment=None).comment is None
    assert AdminApproveRequest(comment="  ").comment == ""


@pytest.fixture
def admin_api(monkeypatch):
    db = Mock()
    admin = SimpleNamespace(
        user_id=1,
        role=UserRole.admin,
        account_status=AccountStatus.active,
    )
    monkeypatch.setitem(app.dependency_overrides, get_current_user, lambda: admin)
    monkeypatch.setitem(app.dependency_overrides, get_db, lambda: db)
    services = []
    for name in (
        "approve_application",
        "reject_application",
        "request_application_corrections",
        "review_application_document",
    ):
        service = Mock()
        monkeypatch.setattr(admin_verification, name, service)
        services.append(service)
    with TestClient(app) as client:
        yield client, db, services


@pytest.mark.parametrize(("path", "field", "fixed"), [
    ("reject", "reason", {}),
    ("request-corrections", "reason", {}),
    ("decision", "review_note", {"decision": "approved"}),
    ("decision", "review_note", {"decision": "rejected"}),
    ("decision", "review_note", {"decision": "request_corrections"}),
    ("documents/20/review", "review_note", {"decision": "approved"}),
    ("documents/20/review", "review_note", {"decision": "rejected"}),
])
@pytest.mark.parametrize("value", ["Valid\x00 review note", "Valid review note\x00"])
def test_admin_verification_rejects_null_before_any_mutation(admin_api, path, field, fixed, value):
    client, db, services = admin_api
    response = client.post(
        f"/api/v1/admin/organization-applications/10/{path}",
        json={**fixed, field: value},
    )

    assert response.status_code == 422
    error = response.json()["error"]
    assert error["code"] == "VALIDATION_ERROR"
    assert field in {item["field"] for item in error["fields"]}
    for service in services:
        service.assert_not_called()
    assert db.mock_calls == []
