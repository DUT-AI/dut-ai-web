"""Tests for redacted internal diagnostics and code-free user responses."""

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.exceptions import (
    ErrorCategory,
    build_diagnostic_record,
    redact_secrets,
    register_exception_handlers,
)


def test_redact_secrets_masks_credentials():
    raw = (
        "password=hunter2 token: abc123 authorization: Bearer eyJhbGciOi.xyz "
        "cookie: access_token=leak; refresh_token=leak2 apiKey=key-999 secret=shhh"
    )

    redacted = redact_secrets(raw)

    for secret in ("hunter2", "abc123", "eyJhbGciOi.xyz", "leak", "leak2", "key-999", "shhh"):
        assert secret not in redacted
    assert redacted.count("***") >= 5


def test_diagnostic_record_has_required_fields_and_redacts_cause():
    record = build_diagnostic_record(
        layer="fastapi",
        action_or_route="/api/v1/media/upload",
        category=ErrorCategory.INTERNAL_ERROR,
        error=RuntimeError("MinIO failed password=hunter2"),
        include_stack=True,
    )

    assert set(record) >= {
        "timestamp",
        "layer",
        "actionOrRoute",
        "category",
        "causeName",
        "causeMessage",
        "stack",
    }
    assert record["category"] == "INTERNAL_ERROR"
    assert record["causeName"] == "RuntimeError"
    assert "hunter2" not in record["causeMessage"]
    assert "hunter2" not in record["stack"]


def test_http_response_contains_no_error_codes():
    app = FastAPI()
    register_exception_handlers(app)

    @app.get("/explode")
    def explode():
        raise ValueError("db_password=topsecret")

    client = TestClient(app, raise_server_exceptions=False)
    response = client.get("/explode")
    body = response.json()

    serialized = str(body)
    assert "topsecret" not in serialized
    assert "ERR_" not in serialized
    assert "Traceback" not in serialized
    assert set(body) >= {"detail", "message", "category", "retryable", "requiresReauth"}
