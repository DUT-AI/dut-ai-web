# Research: Friendly User-Facing Error Messages

**Feature**: `012-friendly-error-messages` | **Date**: 2026-12-13 | **Spec**: [spec.md](../spec.md)

## 1. Error Audit Across the Full-Stack Codebase

### Findings
An audit of `frontend/` and `backend/` identified five concrete leak paths where internal or raw backend errors currently reach users:

1. **Next.js API Route Handlers (`frontend/app/api/**`)**:
   - Routes such as `frontend/app/api/upload/route.ts` and `frontend/app/api/admin/blogs/import-notion/route.ts` return `{ error: error?.message || '...' }`, forwarding raw MinIO/S3, ZIP parser, or runtime error strings and mentioning internal infrastructure (`MinIO`).
   - Routes using `errorResponse()` in `frontend/lib/cors.ts` (e.g., `blogs`, `posts`, `projects`, `members/me/portfolio`) return English technical strings like `'Internal server error'`, `'Failed to fetch blogs'`, `'Unauthorized'` instead of consistent Vietnamese user guidance.
2. **Next.js Server Actions (`frontend/app/admin/**/actions.ts`)**:
   - `loginAdminAction`, `saveBlogAction`, `saveProjectAction`, `saveIntroductionAction`, `saveKeywordAction` catch exceptions and return `{ error: error?.message || '...' }`, leaking Drizzle/PostgreSQL constraint messages or Node `fetch failed` messages directly into form alert banners.
   - `delete*Action` handlers throw raw errors (e.g., `throw new Error('FORBIDDEN_CONTENT_ROLE_REQUIRED')`) or let database errors bubble unhandled.
3. **External / Upstream Service Clients (`frontend/lib/auth-sso.ts`, `frontend/lib/manage-users.ts`, `frontend/lib/minio.ts`, `frontend/features/auth/context/SsoAuthContext.tsx`)**:
   - `fetchCurrentSsoUser()` catches network/timeout errors (`ETIMEDOUT`, `AbortError`) and collapses them into `null`, causing `/api/auth/me` to return `401` ("session invalid") even when the real issue is upstream unavailability (`503`).
   - `SsoAuthContext.tsx` stores `err?.message || 'Failed to fetch session'` in client state.
   - `loginAdminAction()` lacks an explicit `AbortSignal.timeout(...)` on `AUTH_LOGIN_URL` and forwards `err?.message` to the login UI.
4. **Python FastAPI Backend (`backend/app/main.py`, `backend/app/core/base_service.py`, `backend/app/v1/media/service.py`)**:
   - `backend/app/main.py` has no global exception handlers (`RequestValidationError`, `StarletteHTTPException`, `Exception`). Unhandled exceptions return generic/raw server failures, Pydantic validation failures return raw field/type arrays, and `HTTPException` raises English strings (`"Failed to upload file"`, `"{entity_name} not found"`).
5. **App Router Error Boundaries & Session Expiry UX (`frontend/app/**`, client forms)**:
   - `frontend/app/` has `not-found.tsx` and `members/[username]/not-found.tsx`, but lacks `error.tsx`, `global-error.tsx`, and `admin/error.tsx` boundaries.
   - Client handlers in `/admin` do not distinguish `401` session expiration from generic errors, and `SsoAuthContext` / form submissions risk either confusing messages or losing unsaved drafts if redirected immediately.

---

## 2. Architectural Decisions

### Decision 1: Centralized Error Taxonomy & Vietnamese Message Catalog
- **Decision**: Define a canonical, shared set of six `ErrorCategory` values (`VALIDATION_ERROR`, `AUTH_EXPIRED`, `FORBIDDEN`, `NOT_FOUND`, `SERVICE_UNAVAILABLE`, `INTERNAL_ERROR`) with centralized Vietnamese fallback copy in both `frontend/lib/errors/` and `backend/app/core/exceptions.py`.
- **Rationale**: Ensures every public and `/admin` touchpoint speaks with one consistent, polite Vietnamese tone and satisfies `FR-001`, `FR-002`, `FR-003`, and `FR-007` without duplicating ad-hoc strings across 30+ routes.
- **Alternatives Considered**:
  - *Per-route hardcoded Vietnamese strings*: Rejected because routes inevitably drift in tone, forget timeout vs. validation distinctions, and reintroduce `error.message` leaks over time.
  - *Client-side only translation dictionary matching raw English strings*: Rejected as brittle because Drizzle, Postgres, Node `undici`, MinIO, and FastAPI emit hundreds of unpredictable strings.

### Decision 2: Explicit Sanitization Boundary (`SafeUserError` / Allowlist)
- **Decision**: Introduce an explicit user-safe error class (`SafeUserError` in TypeScript; `AppUserError` in FastAPI) for intentional validation, business-rule, permission, and not-found messages. At every API/Action/SSR boundary, only errors explicitly tagged as user-safe (or mapped from known safe statuses like Zod validation issues) pass their message through; all unknown `Error` instances, database errors, network errors (`ETIMEDOUT`, `ECONNREFUSED`, `AbortError`), and MinIO/S3 exceptions are logged internally and replaced with the category's standardized Vietnamese message.
- **Rationale**: Satisfies `FR-004` ("only explicitly approved, user-safe messages are shown") and prevents accidental leaks from future code changes (`catch (err)` can never accidentally forward `err.message`).
- **Alternatives Considered**:
  - *Regex blocklist filtering `err.message`*: Rejected because blocklists inevitably miss new library or runtime error formats.

### Decision 3: Backward-Compatible Response Envelope Without UI Error Codes
- **Decision**: Preserve existing response shapes (`{ error: string }` via `errorResponse()` for general API routes and Server Actions; `{ is_success: false, status_code, message, data: null }` for `/api/auth/me`) while optionally including machine-readable non-UI metadata (`category`, `requiresReauth`, `retryable`) for client UX branching. **Strictly omit** any error code, correlation ID, or reference code from user-rendered text (`FR-006`).
- **Rationale**: Keeps existing integration tests (`auth-me-route.test.ts`, `blogs-route.test.ts`) and external callers working cleanly while giving client components structured signals to trigger the "Đăng nhập lại" prompt without exposing codes on screen.
- **Alternatives Considered**:
  - *Changing all API routes to a brand-new incompatible JSON envelope*: Rejected to avoid breaking existing callers and integration tests unnecessarily.

### Decision 4: Distinguishing Upstream Timeouts (`503`) from Auth Failure (`401`)
- **Decision**: Update `fetchCurrentSsoUser()` and `loginAdminAction()` to enforce `AbortSignal.timeout(...)` (per Constitution Principle V) and throw/signal an upstream-unavailable error on network/timeout/5xx failures rather than returning `null`. `/api/auth/me` will return `503` (`SERVICE_UNAVAILABLE`) with a friendly Vietnamese message when the IdP is unreachable, reserving `401` (`AUTH_EXPIRED`) strictly for missing, expired, or rejected tokens.
- **Rationale**: Prevents misinforming users that their session expired when the central IdP (`manage.dutai.io.vn`) simply timed out, and cleanly handles the `ETIMEDOUT` scenario identified in production logs.
- **Alternatives Considered**:
  - *Continuing to return `null` on upstream timeout*: Rejected because it misclassifies outages as invalid credentials or expired sessions.

### Decision 5: Session-Expired Draft Preservation & Re-Authentication UX
- **Decision**: When an interactive action (`saveBlogAction`, `POST /api/upload`, `PUT /api/members/me/portfolio`, etc.) fails due to `AUTH_EXPIRED` (`401`), the client form MUST remain on the current page, keep all user-entered state intact, and render a friendly non-destructive notice (toast/inline banner) containing a direct action button/link ("Đăng nhập lại") that opens `/admin/login` in a new tab or preserves draft context so the user can re-authenticate and retry saving immediately.
- **Rationale**: Directly fulfills the clarified requirement (`FR-003`, `FR-005`, `SC-004`) preventing lost blog posts or portfolio edits on session expiry.
- **Alternatives Considered**:
  - *Immediate `router.push('/admin/login')` on 401*: Rejected because it destroys unsaved client form state.

### Decision 6: App Router Error Boundaries & Toast Deduplication
- **Decision**: Add `frontend/app/error.tsx`, `frontend/app/global-error.tsx`, and `frontend/app/admin/error.tsx` (respecting workspace UI rules: no purple/violet colors, clean Vietnamese copy, Retry + Home navigation buttons). Use a shared client error presenter helper with deterministic Sonner toast `id`s (e.g., `'session-expired'`, `'service-unavailable'`) so simultaneous failing background requests do not spam duplicate popups.
- **Rationale**: Covers SSR/Server Component rendering errors cleanly and prevents alert fatigue during outages.

### Decision 7: FastAPI Global Exception Normalization
- **Decision**: Register global FastAPI handlers in `backend/app/main.py` (`app_user_error_handler`, `validation_exception_handler`, `http_exception_handler`, `unhandled_exception_handler`) using `loguru` for full internal diagnostic logging (with sensitive field redaction) and returning friendly Vietnamese `detail`/`message` responses.
- **Rationale**: Ensures the Python backend (`backend/`) never emits raw Pydantic traces, SQLAlchemy exceptions, or MinIO errors even if called directly or proxied.
