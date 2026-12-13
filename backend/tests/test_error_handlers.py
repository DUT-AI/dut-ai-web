"""Integration/unit tests for the global FastAPI user-safe error handlers."""

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from pydantic import BaseModel

from app.core.exceptions import (
    AppUserError,
    ErrorCategory,
    ERROR_MESSAGES,
    register_exception_handlers,
)


class Payload(BaseModel):
    quantity: int


def build_app() -> FastAPI:
    app = FastAPI()
    register_exception_handlers(app)

    @app.post("/validate")
    def validate(payload: Payload):  # pragma: no cover - exercised via test client
        return {"quantity": payload.quantity}

    @app.get("/boom")
    def boom():
        raise RuntimeError(
            "MinIO connection refused password=super-secret token=abc123"
        )

    @app.get("/http-500")
    def http_500():
        raise HTTPException(status_code=500, detail="Failed to upload file to MinIO")

    @app.get("/http-404")
    def http_404():
        raise HTTPException(status_code=404, detail="Post not found")

    @app.get("/user-error")
    def user_error():
        raise AppUserError(
            "Tiêu đề bài viết không được để trống.",
            category=ErrorCategory.VALIDATION_ERROR,
            status_code=400,
        )

    return app


@pytest.fixture()
def client() -> TestClient:
    return TestClient(build_app(), raise_server_exceptions=False)


def assert_vietnamese_safe(body: dict, category: str) -> None:
    assert body["category"] == category
    assert isinstance(body["detail"], str) and body["detail"]
    assert body["detail"] == body["message"]
    serialized = f"{body}"
    lowered = serialized.lower()
    for forbidden in (
        "minio",
        "postgres",
        "redis",
        "traceback",
        "stack",
        "etimedout",
        "failed",
        "not found",
        "unauthorized",
        "invalid",
    ):
        assert forbidden not in lowered
    assert "http" not in lowered


def test_validation_errors_return_friendly_vietnamese_message(client: TestClient):
    response = client.post("/validate", json={"quantity": "not-a-number"})

    assert response.status_code == 422
    body = response.json()
    assert_vietnamese_safe(body, "VALIDATION_ERROR")
    assert body["requiresReauth"] is False
    assert "input" not in str(body)


def test_http_exception_500_is_masked(client: TestClient):
    response = client.get("/http-500")

    assert response.status_code == 500
    body = response.json()
    assert_vietnamese_safe(body, "INTERNAL_ERROR")
    assert body["retryable"] is True


def test_unhandled_exception_is_masked(client: TestClient):
    response = client.get("/boom")

    assert response.status_code == 500
    body = response.json()
    assert_vietnamese_safe(body, "INTERNAL_ERROR")
    assert body["detail"] == ERROR_MESSAGES[ErrorCategory.INTERNAL_ERROR]


def test_http_exception_english_detail_is_replaced(client: TestClient):
    response = client.get("/http-404")

    assert response.status_code == 404
    body = response.json()
    assert_vietnamese_safe(body, "NOT_FOUND")


def test_http_exception_vietnamese_detail_is_preserved(client: TestClient):
    response = client.get("/user-error")

    assert response.status_code == 400
    body = response.json()
    assert body["detail"] == "Tiêu đề bài viết không được để trống."
    assert body["category"] == "VALIDATION_ERROR"
