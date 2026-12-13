# Interface Contracts: Friendly User-Facing Error Messages

**Feature**: `012-friendly-error-messages` | **Date**: 2026-12-13 | **Spec**: [spec.md](../spec.md)

## 1. Next.js API Route Error Contract (`frontend/app/api/**`)

All API Route Handlers MUST convert internal exceptions and upstream failures through the central error sanitizer before returning a `NextResponse`.

### Response Schema (JSON)
```json
{
  "error": "Hệ thống đang gặp sự cố tạm thời. Vui lòng thử lại sau ít phút.",
  "category": "INTERNAL_ERROR",
  "retryable": true,
  "requiresReauth": false
}
```
*Exception for `/api/auth/me`* (retains existing envelope):
```json
{
  "is_success": false,
  "status_code": 503,
  "message": "Không thể kết nối tới máy chủ xác thực lúc này. Vui lòng thử lại sau.",
  "category": "SERVICE_UNAVAILABLE",
  "requiresReauth": false,
  "data": null
}
```

### Mandatory Rules
1. **No Raw Error Forwarding**: Route handlers MUST NOT pass `error?.message`, `parseError?.message`, `err?.cause`, or infrastructure names (`MinIO`, `PostgreSQL`, `Drizzle`, `Redis`, `S3`) into `error` or `warnings`.
2. **No UI Error/Reference Codes**: `message` / `error` text MUST NOT include error codes, stack traces, or support reference IDs.
3. **CORS Preservation**: All `errorResponse(...)` calls continue attaching `corsHeaders(origin)` as defined in `frontend/lib/cors.ts`.

---

## 2. Next.js Server Action Error Contract (`frontend/app/admin/**/actions.ts`)

Server Actions invoked by admin/member forms and delete buttons MUST return structured, sanitized error objects instead of leaking `error?.message` or throwing raw technical `Error` instances to client components.

### Action Return Shape
```typescript
type ActionResult<T = void> =
  | ({ success?: true } & (T extends void ? {} : T))
  | {
      error: string
      category?: ErrorCategory
      requiresReauth?: boolean
    }
```

### Mandatory Rules
1. `save*Action` and `loginAdminAction`: Catch all persistence, storage, and upstream fetch exceptions; log redacted `DiagnosticErrorRecord` on server; return friendly Vietnamese `{ error, category, requiresReauth }`.
2. `delete*Action`: Return `{ error, category, requiresReauth }` (or throw only `SafeUserError` caught cleanly) instead of throwing raw strings like `'FORBIDDEN_CONTENT_ROLE_REQUIRED'` when invoked from client UI handlers.
3. **Timeout Enforcement**: `loginAdminAction` and external fetch calls MUST specify explicit `AbortSignal.timeout(...)` so unreachable IdP endpoints resolve promptly to `SERVICE_UNAVAILABLE`.

---

## 3. FastAPI Backend Error Contract (`backend/app/**`)

All endpoints under `backend/app/` share global exception handlers registered on `FastAPI` in `backend/app/main.py`.

### Response Schema (JSON)
```json
{
  "detail": "Không thể xử lý yêu cầu lúc này. Vui lòng thử lại sau.",
  "message": "Không thể xử lý yêu cầu lúc này. Vui lòng thử lại sau.",
  "category": "INTERNAL_ERROR"
}
```

### Handler Mapping
| Exception Type | Status | Category | Message Behavior |
|---|---|---|---|
| `AppUserError` | Custom (`400`–`422`) | Explicit | Approved Vietnamese user message |
| `RequestValidationError` | `422` | `VALIDATION_ERROR` | Standardized friendly Vietnamese validation prompt (no raw Pydantic locator/input dumps) |
| `StarletteHTTPException` | `401`/`403`/`404`/`5xx` | Mapped | Mapped Vietnamese message (no raw English `"Failed to upload file"` or `"{entity} not found"`) |
| `Exception` (unhandled) | `500` | `INTERNAL_ERROR` | Standardized Vietnamese fallback; full traceback logged privately via `loguru` |

---

## 4. Client UI & Error Boundary Contract (`frontend/`)

1. **Form & Action Preservation (`FR-005`, `SC-004`)**:
   - Interactive mutations (form submit, upload, import, delete) MUST keep all user-entered state intact on failure.
   - When `requiresReauth === true` (or HTTP `401`), display the friendly session-expired notice with a direct **"Đăng nhập lại"** action (opening `/admin/login` without discarding current form inputs).
2. **Toast Deduplication**:
   - Background or multi-request outages MUST pass a stable category-based toast ID (e.g. `toast.error(msg, { id: 'error-service-unavailable' })`) so simultaneous failures do not stack identical popups.
3. **App Router Error Boundaries**:
   - `frontend/app/error.tsx`, `frontend/app/global-error.tsx`, and `frontend/app/admin/error.tsx` MUST render clean Vietnamese recovery screens ("Thử lại" + "Về trang chủ") with zero raw `error.message` or `error.digest` displayed on screen.
4. **External Service Resilience**:
   - `fetchCurrentSsoUser()` MUST distinguish upstream network/timeout/5xx errors (`SERVICE_UNAVAILABLE` → HTTP `503`) from invalid/expired tokens (`AUTH_EXPIRED` → HTTP `401`).
   - `SsoAuthContext` MUST expose friendly Vietnamese error messages when `/api/auth/me` fails due to network or `503` errors, never raw `'Failed to fetch session'` or browser `TypeError`.
