"""Centralized, user-safe error handling for the FastAPI backend.

Every unexpected exception is converted into a polite Vietnamese message, while a
full (credential-redacted) diagnostic record is written privately through loguru.

Never serialize raw exception text, stack traces, infrastructure names or error
codes into an HTTP response.
"""

from __future__ import annotations

import json
import re
import traceback
from enum import Enum
from typing import Any, Iterable, Optional

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from loguru import logger
from starlette.exceptions import HTTPException as StarletteHTTPException


class ErrorCategory(str, Enum):
    VALIDATION_ERROR = "VALIDATION_ERROR"
    AUTH_EXPIRED = "AUTH_EXPIRED"
    FORBIDDEN = "FORBIDDEN"
    NOT_FOUND = "NOT_FOUND"
    SERVICE_UNAVAILABLE = "SERVICE_UNAVAILABLE"
    INTERNAL_ERROR = "INTERNAL_ERROR"


# Canonical Vietnamese user-facing copy (no technical terms, no error codes).
ERROR_MESSAGES: dict[ErrorCategory, str] = {
    ErrorCategory.VALIDATION_ERROR: (
        "Thông tin bạn nhập chưa hợp lệ. Vui lòng kiểm tra lại và thử lại."
    ),
    ErrorCategory.AUTH_EXPIRED: (
        "Phiên đăng nhập của bạn đã hết hạn. Vui lòng đăng nhập lại để tiếp tục."
    ),
    ErrorCategory.FORBIDDEN: "Bạn không có quyền thực hiện thao tác này.",
    ErrorCategory.NOT_FOUND: (
        "Không tìm thấy nội dung bạn đang tìm. Vui lòng quay lại và thử lại."
    ),
    ErrorCategory.SERVICE_UNAVAILABLE: (
        "Không thể kết nối tới dịch vụ lúc này. Vui lòng thử lại sau ít phút."
    ),
    ErrorCategory.INTERNAL_ERROR: (
        "Hệ thống đang gặp sự cố tạm thời. Vui lòng thử lại sau ít phút."
    ),
}

DEFAULT_STATUS: dict[ErrorCategory, int] = {
    ErrorCategory.VALIDATION_ERROR: 422,
    ErrorCategory.AUTH_EXPIRED: 401,
    ErrorCategory.FORBIDDEN: 403,
    ErrorCategory.NOT_FOUND: 404,
    ErrorCategory.SERVICE_UNAVAILABLE: 503,
    ErrorCategory.INTERNAL_ERROR: 500,
}

RETRYABLE_CATEGORIES = {
    ErrorCategory.SERVICE_UNAVAILABLE,
    ErrorCategory.INTERNAL_ERROR,
}

_TECHNICAL_PATTERNS = re.compile(
    r"(?i)"
    r"(minio|postgres(?:ql)?|drizzle|redis|undici|\bs3\b|\bsql\b|sqlstate|"
    r"stack\s*trace|traceback|typeerror|referenceerror|syntaxerror|"
    r"fetch failed|socket hang up|xml parse error|"
    r"\b(?:etimedout|econnrefused|econnreset|enotfound|epipe)\b|"
    r"http\s*[45]\d{2}|status\s*[:=]?\s*[45]\d{2}|"
    r"\bfailed\b|\bnot found\b|\bunauthorized\b|\binvalid\b|\brequired\b|"
    r"\bexception\b|\berror\b)",
)

_MACHINE_CODE_PATTERN = re.compile(r"\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b")
_VIETNAMESE_PATTERN = re.compile(
    r"[àáảãạăâằắẳẵặầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]",
    re.IGNORECASE,
)

_SENSITIVE_KEY_PATTERN = re.compile(
    r"(?i)(password|passwd|pwd|token|access[_-]?token|refresh[_-]?token|authorization|"
    r"cookie|api[_-]?key|secret|credential)([\"']?\s*[:=]\s*)"
    r"(\"[^\"]*\"|'[^']*'|[^\s,;&}\]]+)"
)
_COOKIE_HEADER_PATTERN = re.compile(r"(?i)(cookie\s*[:=]\s*)[^\n]+")
_BEARER_PATTERN = re.compile(r"(?i)(bearer\s+)[A-Za-z0-9._~+/=-]+")
_BASIC_PATTERN = re.compile(r"(?i)(basic\s+)[A-Za-z0-9+/=]+")


def redact_secrets(value: Any) -> str:
    """Mask credentials in free-form diagnostic text before logging."""
    if value is None:
        return ""

    text = value if isinstance(value, str) else str(value)

    text = _COOKIE_HEADER_PATTERN.sub(r"\1***", text)
    text = _BEARER_PATTERN.sub(r"\1***", text)
    text = _BASIC_PATTERN.sub(r"\1***", text)
    text = _SENSITIVE_KEY_PATTERN.sub(
        lambda match: f"{match.group(1)}{match.group(2)}***",
        text,
    )
    return text


def is_user_safe_message(message: Any) -> bool:
    """True when a message contains no technical details, codes or English errors."""
    if not isinstance(message, str):
        return False

    trimmed = message.strip()
    if not trimmed or len(trimmed) > 500:
        return False
    if _TECHNICAL_PATTERNS.search(trimmed):
        return False
    if _MACHINE_CODE_PATTERN.search(trimmed):
        return False
    return True


def ensure_safe_message(message: Optional[str], category: ErrorCategory) -> str:
    if message and is_user_safe_message(message):
        return message.strip()
    return ERROR_MESSAGES[category]


def status_to_category(status_code: int) -> ErrorCategory:
    if status_code == 401:
        return ErrorCategory.AUTH_EXPIRED
    if status_code == 403:
        return ErrorCategory.FORBIDDEN
    if status_code == 404:
        return ErrorCategory.NOT_FOUND
    if status_code in (400, 409, 413, 415, 422):
        return ErrorCategory.VALIDATION_ERROR
    if status_code in (408, 425, 429, 502, 503, 504):
        return ErrorCategory.SERVICE_UNAVAILABLE
    if status_code >= 500:
        return ErrorCategory.INTERNAL_ERROR
    return ErrorCategory.VALIDATION_ERROR


def is_retryable(category: ErrorCategory) -> bool:
    return category in RETRYABLE_CATEGORIES


def requires_reauth(category: ErrorCategory) -> bool:
    return category == ErrorCategory.AUTH_EXPIRED


class AppUserError(StarletteHTTPException):
    """An explicitly approved, user-safe error raised by application code."""

    def __init__(
        self,
        message: str,
        *,
        category: ErrorCategory = ErrorCategory.VALIDATION_ERROR,
        status_code: Optional[int] = None,
        headers: Optional[dict[str, str]] = None,
        warnings: Optional[Iterable[str]] = None,
    ) -> None:
        safe_message = ensure_safe_message(message, category)
        super().__init__(
            status_code=status_code or DEFAULT_STATUS.get(category, 400),
            detail=safe_message,
            headers=headers,
        )
        self.user_message = safe_message
        self.category = category
        self.warnings = [
            warning.strip()
            for warning in (warnings or [])
            if isinstance(warning, str) and is_user_safe_message(warning)
        ]


def build_diagnostic_record(
    *,
    layer: str,
    action_or_route: str,
    category: ErrorCategory,
    error: Optional[BaseException] = None,
    cause_message: Optional[str] = None,
    upstream_target: Optional[str] = None,
    include_stack: bool = False,
) -> dict[str, Any]:
    """Builds a structured, redacted diagnostic record (internal logs only)."""
    from datetime import datetime, timezone

    if cause_message is None:
        cause_message = str(error) if error is not None else "Unknown error"

    record: dict[str, Any] = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "layer": layer,
        "actionOrRoute": action_or_route,
        "category": category.value,
        "causeMessage": redact_secrets(cause_message),
    }

    if upstream_target:
        record["upstreamTarget"] = upstream_target

    if error is not None:
        record["causeName"] = type(error).__name__

    if include_stack and error is not None:
        record["stack"] = redact_secrets(
            "".join(traceback.format_exception(type(error), error, error.__traceback__))
        )
    elif include_stack:
        record["stack"] = redact_secrets(traceback.format_exc())

    return record


def _log_diagnostic(record: dict[str, Any], *, level: str = "warning") -> None:
    try:
        payload = json.dumps(record, ensure_ascii=False)
    except Exception:  # pragma: no cover - defensive only
        payload = str(record)

    log_method = getattr(logger, level, logger.warning)
    log_method("[error-diagnostic] {}", payload)


def _error_response(
    status_code: int,
    message: str,
    category: ErrorCategory,
    *,
    headers: Optional[dict[str, str]] = None,
    warnings: Optional[Iterable[str]] = None,
) -> JSONResponse:
    body: dict[str, Any] = {
        "detail": message,
        "message": message,
        "category": category.value,
        "retryable": is_retryable(category),
        "requiresReauth": requires_reauth(category),
    }
    safe_warnings = [warning for warning in (warnings or []) if warning]
    if safe_warnings:
        body["warnings"] = safe_warnings

    return JSONResponse(status_code=status_code, content=body, headers=headers)


async def app_user_error_handler(request: Request, exc: AppUserError) -> JSONResponse:
    category = exc.category
    _log_diagnostic(
        build_diagnostic_record(
            layer="fastapi",
            action_or_route=request.url.path,
            category=category,
            error=exc,
            cause_message=exc.user_message,
        ),
        level="debug" if exc.status_code < 500 else "error",
    )
    return _error_response(
        exc.status_code,
        exc.user_message,
        category,
        headers=dict(exc.headers) if exc.headers else None,
        warnings=exc.warnings,
    )


async def validation_exception_handler(
    request: Request, exc: RequestValidationError
) -> JSONResponse:
    # Never log raw input values: they may contain passwords or tokens.
    safe_errors = [
        {key: value for key, value in error.items() if key != "input"}
        for error in exc.errors()
    ]
    _log_diagnostic(
        build_diagnostic_record(
            layer="fastapi",
            action_or_route=request.url.path,
            category=ErrorCategory.VALIDATION_ERROR,
            error=exc,
            cause_message=json.dumps(safe_errors, ensure_ascii=False, default=str),
        ),
        level="debug",
    )
    return _error_response(
        422,
        ERROR_MESSAGES[ErrorCategory.VALIDATION_ERROR],
        ErrorCategory.VALIDATION_ERROR,
    )


async def http_exception_handler(
    request: Request, exc: StarletteHTTPException
) -> JSONResponse:
    category = status_to_category(exc.status_code)

    if category in (ErrorCategory.INTERNAL_ERROR, ErrorCategory.SERVICE_UNAVAILABLE):
        message = ERROR_MESSAGES[category]
    elif isinstance(exc.detail, str) and _VIETNAMESE_PATTERN.search(exc.detail):
        message = ensure_safe_message(exc.detail, category)
    else:
        message = ERROR_MESSAGES[category]

    _log_diagnostic(
        build_diagnostic_record(
            layer="fastapi",
            action_or_route=request.url.path,
            category=category,
            error=exc,
            cause_message=str(exc.detail),
            include_stack=exc.status_code >= 500,
        ),
        level="error" if exc.status_code >= 500 else "debug",
    )

    return _error_response(
        exc.status_code,
        message,
        category,
        headers=dict(exc.headers) if exc.headers else None,
    )


async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    _log_diagnostic(
        build_diagnostic_record(
            layer="fastapi",
            action_or_route=request.url.path,
            category=ErrorCategory.INTERNAL_ERROR,
            error=exc,
            include_stack=True,
        ),
        level="error",
    )
    return _error_response(
        500,
        ERROR_MESSAGES[ErrorCategory.INTERNAL_ERROR],
        ErrorCategory.INTERNAL_ERROR,
    )


def register_exception_handlers(app: FastAPI) -> None:
    """Registers the global user-safe exception handlers on a FastAPI app."""
    app.add_exception_handler(AppUserError, app_user_error_handler)
    app.add_exception_handler(RequestValidationError, validation_exception_handler)
    app.add_exception_handler(StarletteHTTPException, http_exception_handler)
    app.add_exception_handler(Exception, unhandled_exception_handler)
