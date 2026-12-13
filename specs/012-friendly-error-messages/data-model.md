# Data Model: Friendly User-Facing Error Messages

**Feature**: `012-friendly-error-messages` | **Date**: 2026-12-13 | **Spec**: [spec.md](../spec.md)

This feature introduces conceptual error-handling structures (no new database tables or schema migrations are required).

---

## 1. Entities & Schemas

### 1.1 `ErrorCategory` (Enumeration)
Canonical classification governing how every backend/upstream/server error is mapped to user-facing copy and UI recovery behavior.

| Value | Typical Triggers | Default HTTP Status | User Recovery Action |
|---|---|---|---|
| `VALIDATION_ERROR` | Missing required fields, invalid format, oversized/unsupported file, duplicate unique value (e.g., slug/username) | `400`, `413`, `415`, `422` | Fix highlighted/described input and resubmit |
| `AUTH_EXPIRED` | Missing/expired/invalid session token, unauthenticated action | `401` | Stay on page (preserve draft); click "Đăng nhập lại" |
| `FORBIDDEN` | Authenticated user lacks required role/ownership (e.g., non-Content user on `/admin/blogs`) | `403` | Navigate back or contact administrator |
| `NOT_FOUND` | Requested post, project, event, introduction, keyword, or member profile does not exist | `404` | Navigate back to listing or home |
| `SERVICE_UNAVAILABLE` | External/upstream timeout (`ETIMEDOUT`, `AbortError`), unreachable SSO/manage API, temporary storage outage | `502`, `503`, `504` | Retry action after a moment |
| `INTERNAL_ERROR` | Unhandled exceptions, database query failures, malformed upstream responses, unknown errors | `500` | Retry later; no technical details or codes displayed |

---

### 1.2 `UserFacingErrorNotice` (API / Action Output Shape)
The sanitized payload crossing from backend/server layers to frontend UI components.

| Field | Type | Required | Constraints & Rules |
|---|---|---|---|
| `category` | `ErrorCategory` | Yes (optional on legacy callers) | One of the 6 canonical categories above |
| `message` | `string` | Yes | Natural, polite Vietnamese message; MUST NOT contain stack traces, SQL/ORM terms, internal service names (e.g., `MinIO`, `PostgreSQL`, `Redis`), hostnames, raw exception text, or numeric/reference error codes |
| `retryable` | `boolean` | Yes | `true` for `SERVICE_UNAVAILABLE` / `INTERNAL_ERROR` (and transient failures); `false` for `FORBIDDEN` / `NOT_FOUND` |
| `requiresReauth` | `boolean` | Yes | `true` only when `category === 'AUTH_EXPIRED'` |
| `warnings` | `string[]` | No | Used for partial-success operations (e.g., Notion ZIP import where some images failed); each item MUST be sanitized Vietnamese |

**Compatibility Projection**:
- Standard Next.js API Routes (`errorResponse`): `{ error: message, category, retryable, requiresReauth }` (preserves existing `error` string property).
- Server Actions: `{ error: message, category, requiresReauth }` (preserves existing `error` string property).
- `/api/auth/me`: `{ is_success: false, status_code, message, category, requiresReauth, data: null }` (preserves existing auth envelope).
- FastAPI Backend: `{ detail: message, message, category }` (preserves FastAPI's `detail` key while ensuring Vietnamese user-safe text).

---

### 1.3 `DiagnosticErrorRecord` (Server-Side Internal Log Only)
Structured diagnostic log written strictly to server/container stdout/stderr (`console.error` in Next.js, `loguru` in FastAPI). **Never serialized into HTTP/Action responses or rendered in UI.**

| Field | Type | Required | Security / Redaction Rule |
|---|---|---|---|
| `timestamp` | ISO-8601 string | Yes | Generated at capture time |
| `layer` | `'nextjs-api' \| 'nextjs-action' \| 'nextjs-ssr' \| 'upstream-fetch' \| 'fastapi'` | Yes | Identifies origin tier |
| `actionOrRoute` | `string` | Yes | Route path or server action name (no query tokens) |
| `category` | `ErrorCategory` | Yes | Assigned classification |
| `upstreamTarget` | `string` | No | Service name/host without credentials or secret tokens |
| `causeName` | `string` | No | Error class/code (e.g., `ETIMEDOUT`, `TimeoutError`, `PostgresError`) |
| `causeMessage` | `string` | Yes | Technical error detail with `password`, `token`, `authorization`, `cookie`, and `apiKey` values redacted |
| `stack` | `string` | No | Stack trace for operator debugging in container logs |

---

## 2. State & Processing Lifecycle

```text
[Error Thrown / Non-OK Upstream Response]
                  │
                  ▼
      [1. Classify & Sanitize]
       ├─ Known SafeUserError / Safe Validation? ──▶ Use approved Vietnamese message
       ├─ Network / Abort / ETIMEDOUT / 502-504?  ──▶ SERVICE_UNAVAILABLE (Vietnamese)
       ├─ Auth Missing / Expired / 401?           ──▶ AUTH_EXPIRED (Vietnamese + requiresReauth=true)
       ├─ Permission Denied / 403?                ──▶ FORBIDDEN (Vietnamese)
       ├─ Not Found / 404?                        ──▶ NOT_FOUND (Vietnamese)
       └─ Anything else (DB, MinIO, unknown)?     ──▶ INTERNAL_ERROR (Vietnamese fallback)
                  │
        ┌─────────┴──────────┐
        ▼                    ▼
[2a. Internal Log]    [2b. Sanitized Notice]
Write redacted        Return UserFacingErrorNotice
DiagnosticErrorRecord (zero codes/internals)
to server logs               │
                             ▼
                    [3. Client UI Presentation]
                     ├─ requiresReauth=true ──▶ Keep form inputs + prompt "Đăng nhập lại"
                     ├─ Page SSR crash       ──▶ Error boundary (Vietnamese + Retry/Home)
                     └─ Interactive failure  ──▶ Toast/inline alert (deduplicated by category) + preserve form
```
