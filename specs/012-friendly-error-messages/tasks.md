---

description: "Actionable, dependency-ordered task list for Friendly User-Facing Error Messages"
---

# Tasks: Friendly User-Facing Error Messages

**Input**: Design documents from `/specs/012-friendly-error-messages/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/error-response-contract.md`, `quickstart.md`

**Tests**: Included per project Constitution Principle IV (Full Test Pyramid Enforcement) and `quickstart.md` validation scenarios so each user story is independently testable.

**Organization**: Tasks are grouped by user story (`US1` = P1 MVP, `US2` = P2, `US3` = P3) to enable independent implementation and verification.

## Format: `[ID] [P?] [Story?] Description with file path`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: User story label (`[US1]`, `[US2]`, `[US3]`) for story phases only
- Every task includes exact repository file paths

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Create the shared error-handling directory structure and test scaffolding across `frontend/` and `backend/`.

- [X] T001 Create shared frontend error module directory structure in `frontend/lib/errors/` (`types.ts`, `catalog.ts`, `sanitizer.ts`, `client.ts`)
- [X] T002 [P] Create backend error-handler test directory in `backend/tests/` (`__init__.py`, `conftest.py`)
- [X] T003 [P] Verify baseline frontend and backend tooling (`frontend/package.json` lint/test scripts and `backend/pyproject.toml` pytest availability)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Core error classification, Vietnamese catalog, sanitization boundary, redaction logger, and FastAPI global exception framework required before any user story can run.

**⚠️ CRITICAL**: No user story implementation begins until this phase is complete.

- [X] T004 Define `ErrorCategory` (`VALIDATION_ERROR`, `AUTH_EXPIRED`, `FORBIDDEN`, `NOT_FOUND`, `SERVICE_UNAVAILABLE`, `INTERNAL_ERROR`), `UserFacingErrorNotice` (`category`, `message`, `retryable`, `requiresReauth`, optional `warnings`), `ActionResult`, and `DiagnosticErrorRecord` (`timestamp`, `layer`, `actionOrRoute`, `category`, `upstreamTarget`, `causeName`, `causeMessage`, `stack`) types in `frontend/lib/errors/types.ts`
- [X] T005 [P] Create canonical Vietnamese message catalog for every `ErrorCategory` (polite tone, zero technical terms, zero reference/error codes) in `frontend/lib/errors/catalog.ts`
- [X] T006 Implement `SafeUserError`, error classification (network/timeout `ETIMEDOUT`/`AbortError` → `SERVICE_UNAVAILABLE`, auth `401` → `AUTH_EXPIRED`, forbidden `403` → `FORBIDDEN`, not found `404` → `NOT_FOUND`, unknown/DB/storage → `INTERNAL_ERROR`), and credential-redacting logger (`password`, `token`, `authorization`, `cookie`, `apiKey` masked) in `frontend/lib/errors/sanitizer.ts` (depends on T004, T005)
- [X] T007 [P] Implement client-side response/action error parser, Sonner toast deduplication by category ID (`toast.error(msg, { id })`), and `requiresReauth` action descriptor in `frontend/lib/errors/client.ts` (depends on T004, T005)
- [X] T008 Integrate sanitizer into `errorResponse()` (preserving `{ error }` compatibility while attaching `category`, `retryable`, `requiresReauth` and CORS headers) in `frontend/lib/cors.ts` (depends on T006)
- [X] T009 [P] Create `AppUserError`, `ErrorCategory`, Vietnamese fallback catalog, credential-redacting `loguru` helper, and global FastAPI exception handlers (`app_user_error_handler`, `validation_exception_handler`, `http_exception_handler`, `unhandled_exception_handler`) in `backend/app/core/exceptions.py`
- [X] T010 Register global FastAPI exception handlers from `backend/app/core/exceptions.py` on the `FastAPI` app in `backend/app/main.py` (depends on T009)

**Checkpoint**: Shared sanitization boundaries and message catalogs are ready in both `frontend/` and `backend/`.

---

## Phase 3: User Story 1 - Standardized Friendly Messages for System Errors (Priority: P1) 🎯 MVP

**Goal**: Ensure 100% of unexpected internal backend, database, storage, and external service (`ETIMEDOUT`) failures display a clean, polite Vietnamese fallback notice without exposing raw technical messages, infrastructure names (`MinIO`, `PostgreSQL`, `Redis`), stack traces, or error codes.

**Independent Test**: Simulate unexpected failures across Next.js API routes, Server Actions, external SSO/member directory timeouts, FastAPI endpoints, and SSR rendering; confirm the user sees only friendly Vietnamese text with zero internal details.

### Tests for User Story 1

> **NOTE**: Write these tests FIRST and verify they fail before implementing US1 changes.

- [X] T011 [P] [US1] Add unit tests covering `SafeUserError` allowlist vs. raw `Error` masking (`ETIMEDOUT`, `fetch failed`, `PostgresError`, `MinIO`), `AbortError` → `SERVICE_UNAVAILABLE`, and zero technical/reference codes in `frontend/tests/unit/error-sanitizer.test.ts`
- [X] T012 [P] [US1] Add FastAPI integration/unit tests verifying `RequestValidationError`, `HTTPException(500)`, and unhandled `Exception` return Vietnamese `detail`/`message` without tracebacks in `backend/tests/test_error_handlers.py`
- [X] T013 [P] [US1] Add Next.js integration tests verifying `GET /api/auth/me` returns `503` `SERVICE_UNAVAILABLE` on IdP timeout and `POST /api/upload` masks internal storage failures in `frontend/tests/integration/error-masking.test.ts`

### Implementation for User Story 1

- [X] T014 [P] [US1] Update `fetchCurrentSsoUser()` to distinguish upstream timeout/network/5xx errors (`SERVICE_UNAVAILABLE`) from rejected/invalid tokens (`null`) in `frontend/lib/auth-sso.ts`
- [X] T015 [US1] Update `GET /api/auth/me` to return `503` with friendly Vietnamese `SERVICE_UNAVAILABLE` message when upstream IdP is unreachable while preserving `401` for missing/expired tokens in `frontend/app/api/auth/me/route.ts` (depends on T014)
- [X] T016 [P] [US1] Update `getManageUsers()` / `fetchManageUsers()` to throw sanitized `SafeUserError` (`SERVICE_UNAVAILABLE`) when upstream fails and no Redis stale cache exists in `frontend/lib/manage-users.ts`
- [X] T017 [P] [US1] Replace raw `err?.message || 'Failed to fetch session'` with friendly Vietnamese session/connectivity state in `frontend/features/auth/context/SsoAuthContext.tsx`
- [X] T018 [P] [US1] Sanitize `POST /api/upload` catch blocks to remove raw `error?.message` and `MinIO` references in `frontend/app/api/upload/route.ts`
- [X] T019 [P] [US1] Sanitize `POST /api/admin/blogs/import-notion` catch blocks and partial `uploadWarnings` (remove `parseError?.message`, `error?.message`, and `MinIO` names) in `frontend/app/api/admin/blogs/import-notion/route.ts`
- [X] T020 [US1] Normalize all remaining English `500` `errorResponse(...)` messages to sanitized Vietnamese fallbacks across domain API routes (`frontend/app/api/blogs/**`, `frontend/app/api/posts/**`, `frontend/app/api/projects/**`, `frontend/app/api/public-events/**`, `frontend/app/api/introductions/**`, `frontend/app/api/keywords/**`, `frontend/app/api/homepage/route.ts`, `frontend/app/api/members/**`, `frontend/app/api/users/route.ts`)
- [X] T021 [P] [US1] Add `AbortSignal.timeout(8000)` to `AUTH_LOGIN_URL` fetch and sanitize `loginAdminAction` error responses in `frontend/app/admin/actions.ts`
- [X] T022 [P] [US1] Sanitize catch blocks (`error?.message` leaks) across content Server Actions in `frontend/app/admin/blogs/actions.ts`, `frontend/app/admin/projects/actions.ts`, `frontend/app/admin/introductions/actions.ts`, `frontend/app/admin/keywords/actions.ts`, `frontend/app/admin/events/actions.ts`, and `frontend/app/admin/generations/actions.ts`
- [X] T023 [P] [US1] Replace raw English `HTTPException` messages with `AppUserError` Vietnamese messages in `backend/app/v1/media/service.py` and `backend/app/core/base_service.py`
- [X] T024 [P] [US1] Create public root Next.js error boundary with polite Vietnamese message and "Thử lại" / "Về trang chủ" actions (no raw error or digest displayed) in `frontend/app/error.tsx`
- [X] T025 [P] [US1] Create root layout fallback error boundary (`global-error.tsx`) and `/admin` portal error boundary (`admin/error.tsx`) in `frontend/app/global-error.tsx` and `frontend/app/admin/error.tsx`

**Checkpoint**: User Story 1 (MVP) is complete and independently verifiable — all technical backend/external errors are masked into friendly Vietnamese notices.

---

## Phase 4: User Story 2 - Clear Guidance for User-Correctable & Access Errors (Priority: P2)

**Goal**: Preserve actionable Vietnamese guidance for validation, file format/size, permission (`403`), not-found (`404`), and expired-session (`401`) failures while keeping unsaved form inputs intact and offering a direct "Đăng nhập lại" action.

**Independent Test**: Trigger validation errors, oversized/unsupported file uploads, unauthorized role actions, missing detail slugs, and expired sessions during form editing; verify actionable Vietnamese guidance appears and unsaved form data is retained.

### Tests for User Story 2

- [X] T026 [P] [US2] Add unit tests for client error/reauth parser, toast deduplication IDs, and `AUTH_EXPIRED` handling in `frontend/tests/unit/error-client.test.ts`
- [X] T027 [P] [US2] Add integration tests verifying `400`/`401`/`403`/`404`/`413`/`415`/`422` routes return `VALIDATION_ERROR`, `AUTH_EXPIRED`, `FORBIDDEN`, and `NOT_FOUND` Vietnamese messages in `frontend/tests/integration/error-categories.test.ts`
- [X] T028 [P] [US2] Add Playwright E2E test verifying form draft preservation + "Đăng nhập lại" notice on expired session and friendly error message on failed submission in `frontend/tests/e2e/friendly-errors.spec.ts`

### Implementation for User Story 2

- [X] T029 [P] [US2] Normalize `400`/`401`/`403`/`404` `errorResponse` messages from English (`'Unauthorized'`, `'Blog not found'`, `'Invalid project ID'`, etc.) to Vietnamese across `frontend/app/api/**`
- [X] T030 [P] [US2] Update `delete*Action` and role-guard branches across `frontend/app/admin/blogs/actions.ts`, `frontend/app/admin/projects/actions.ts`, `frontend/app/admin/introductions/actions.ts`, `frontend/app/admin/keywords/actions.ts`, `frontend/app/admin/events/actions.ts`, and `frontend/app/admin/generations/actions.ts` to return sanitized `FORBIDDEN` / `AUTH_EXPIRED` `ActionResult` instead of throwing raw error strings
- [X] T031 [US2] Update admin content forms (`frontend/app/admin/blogs/BlogForm.tsx`, `frontend/app/admin/posts/PostForm.tsx`, `frontend/app/admin/projects/ProjectForm.tsx`, `frontend/app/admin/events/PublicEventForm.tsx`, `frontend/app/admin/generations/GenerationForm.tsx`, `frontend/app/admin/events/DeleteEventItemButton.tsx`, `frontend/app/admin/blogs/components/BlogKeywordsSection.tsx`) to parse errors via `frontend/lib/errors/client.ts`, remove `MinIO` strings, preserve form state, and render a "Đăng nhập lại" prompt when `requiresReauth` is true (depends on T007, T030)
- [X] T032 [P] [US2] Update `MarkdownEditor.tsx` (replace `alert(...)` and `"MinIO"` upload errors with inline/toast sanitized notice) and `NotionZipImportDialog.tsx` (replace `"MinIO"` references and raw `err.message` fallback, keep friendly partial `warnings`) in `frontend/features/blog/components/MarkdownEditor.tsx` and `frontend/features/blog/components/NotionZipImportDialog.tsx` (depends on T007)
- [X] T033 [P] [US2] Update member portfolio components (`frontend/app/admin/portfolio/page.tsx`, `frontend/features/portfolio/components/admin/PortfolioEditForm.tsx`, `frontend/features/portfolio/components/admin/PersonalProjectsManager.tsx`, `frontend/features/portfolio/components/admin/CvUploader.tsx`) to use `frontend/lib/errors/client.ts`, retain unsaved inputs, and offer "Đăng nhập lại" on `AUTH_EXPIRED` (depends on T007)

**Checkpoint**: User Stories 1 and 2 are both functional — system errors are masked and user-correctable / session-expired scenarios preserve drafts with clear Vietnamese guidance.

---

## Phase 5: User Story 3 - Internal Diagnostics Preserved Without UI Clutter (Priority: P3)

**Goal**: Guarantee full technical context (`DiagnosticErrorRecord`: `timestamp`, `layer`, `actionOrRoute`, `category`, `upstreamTarget`, redacted `causeMessage`, `stack`) is logged privately on the server for every unexpected error while zero reference codes, error codes, or digests appear anywhere on end-user screens.

**Independent Test**: Trigger unexpected errors in both Next.js and FastAPI, assert server logs capture complete redacted diagnostics (`password`/`token`/`cookie`/`apiKey` stripped), and assert client responses and rendered DOM contain zero error/reference codes.

### Tests for User Story 3

- [X] T034 [P] [US3] Add unit tests verifying credential redaction (`password`, `token`, `authorization`, `cookie`, `apiKey`), required `DiagnosticErrorRecord` fields, and absence of codes/IDs in user-facing output in `frontend/tests/unit/error-diagnostics.test.ts`
- [X] T035 [P] [US3] Add backend unit tests verifying `loguru` diagnostic formatting redacts sensitive headers/secrets while omitting codes from HTTP response JSON in `backend/tests/test_error_diagnostics.py`

### Implementation for User Story 3

- [X] T036 [US3] Enforce structured `DiagnosticErrorRecord` emission across all server-side error sanitization paths and SSR `error.tsx` boundaries (`frontend/lib/errors/sanitizer.ts`, `frontend/app/error.tsx`, `frontend/app/admin/error.tsx`) ensuring `error.digest` and internal codes never render in UI
- [X] T037 [P] [US3] Enforce structured redacted `DiagnosticErrorRecord` logging via `loguru` inside global exception handlers in `backend/app/core/exceptions.py`

**Checkpoint**: All three user stories are complete — clean Vietnamese UI with zero code clutter and full redacted server diagnostics.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Final static verification, full-pyramid test run, and end-to-end validation against `quickstart.md`.

- [X] T038 Audit `frontend/` and `backend/` via grep for any remaining raw `error?.message`, `err?.message`, `MinIO`, or English `500` leaks in user-facing responses
- [X] T039 Run frontend quality gates (`npm run lint`, `npx tsc --noEmit`, `npm run test:unit`, `npm run test:integration`) in `frontend/`
- [X] T040 [P] Run backend tests (`uv run pytest`) in `backend/`
- [X] T041 Execute all end-to-end validation scenarios documented in `specs/012-friendly-error-messages/quickstart.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)**: No dependencies — start immediately (`T001`–`T003`).
- **Phase 2 (Foundational)**: Depends on Phase 1 (`T004`–`T010`) — **BLOCKS** all user stories.
- **Phase 3 (US1 - P1 MVP)**: Depends on Phase 2 (`T011`–`T025`). Can ship independently as MVP once checkpoint passes.
- **Phase 4 (US2 - P2)**: Depends on Phase 2 (`T004`–`T008`) and integrates cleanly with Phase 3 routes/actions (`T026`–`T033`).
- **Phase 5 (US3 - P3)**: Depends on Phase 2 (`T006`, `T009`) (`T034`–`T037`). Can run in parallel with Phase 4 once Foundational is complete.
- **Phase 6 (Polish)**: Depends on completion of all target stories (`T038`–`T041`).

### Within Each User Story

1. Write failing unit/integration/E2E tests first.
2. Implement server/service sanitization and contracts.
3. Update client components / error boundaries.
4. Verify all story tests pass before advancing.

---

## Parallel Opportunities

### Phase 2 Parallel Batch (after T004)
- `T005` (`catalog.ts`), `T007` (`client.ts` after T005), and `T009` (`backend/app/core/exceptions.py`) can run in parallel.

### User Story 1 Parallel Batch
```text
Tests:  T011 (unit sanitizer) | T012 (FastAPI pytest) | T013 (integration error masking)
Server: T014 (auth-sso) | T016 (manage-users) | T018 (upload) | T019 (import-notion) | T021 (admin login) | T022 (admin actions) | T023 (FastAPI services)
UI:     T017 (SsoAuthContext) | T024 (app/error.tsx) | T025 (global-error.tsx & admin/error.tsx)
```

### User Story 2 Parallel Batch
```text
Tests:  T026 (unit client) | T027 (integration categories) | T028 (Playwright E2E)
Server: T029 (API 4xx Vietnamese) | T030 (Server Actions 401/403)
Client: T032 (MarkdownEditor & NotionZipImportDialog) | T033 (Portfolio components)
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)
1. Complete **Phase 1 (Setup)** + **Phase 2 (Foundational)**.
2. Complete **Phase 3 (User Story 1)**.
3. **STOP & VALIDATE**: Run `T011`–`T013` and verify no raw technical/backend/external errors leak on any endpoint or page.
4. Ready to deploy as immediate security & UX improvement.

### Incremental Delivery
1. Foundation ready (`T001`–`T010`).
2. Deliver **US1** (`T011`–`T025`) → eliminates technical & external timeout leaks.
3. Deliver **US2** (`T026`–`T033`) → refines user-fixable guidance & draft-preserving re-auth.
4. Deliver **US3** (`T034`–`T037`) → hardens redacted internal diagnostics & zero UI code clutter.
5. Finish **Phase 6** (`T038`–`T041`) → full verification & quality gates.


---

## Phase 7: Convergence

- [X] T042 CRITICAL: Import `redactSensitive` from `@/lib/errors/sanitizer` and fix Prettier formatting in `frontend/app/admin/events/actions.ts` so `npx tsc --noEmit` and `npm run lint` pass cleanly per Constitution IV (contradicts)
- [X] T043 Wrap Server-Component `<form action={...}>` handlers in `frontend/app/admin/blogs/page.tsx`, `frontend/app/admin/projects/page.tsx`, `frontend/app/admin/keywords/page.tsx`, and `frontend/app/admin/introductions/page.tsx` with client action components that inspect `noticeFromActionResult` and render `<ErrorNotice>` or deduplicated Sonner toasts instead of silently discarding `{ error, category, requiresReauth }` per FR-005 (partial)
- [X] T044 Update the `"Đăng nhập lại"` link in `frontend/components/errors/ErrorNotice.tsx` to open `/admin/login` in a new tab (`target="_blank" rel="noopener noreferrer"`) so users do not lose unsaved form inputs when re-authenticating per SC-004 (partial)
- [X] T045 Wrap `frontend/app/api/newsletter/route.ts` (masking raw `pliny/newsletter` `error.message` and English copy) and `frontend/app/api/og/blog/[slug]/route.ts` (replacing `'Blog not found'` and adding `handleRouteError`) with the `frontend/lib/errors/sanitizer.ts` / `frontend/lib/cors.ts` boundary per FR-001 (partial)
- [X] T046 Add Playwright E2E test cases in `frontend/tests/e2e/friendly-errors.spec.ts` verifying that an authenticated form/upload failure (`401` `AUTH_EXPIRED` and `500` `INTERNAL_ERROR`) preserves unsaved inputs, shows a friendly Vietnamese notice, and renders `"Đăng nhập lại"` per T028 (partial)
- [X] T047 Update `apiFetch` in `frontend/lib/api-client.ts` to emit a structured `DiagnosticErrorRecord` and throw `SafeUserError` instead of raw English `API ${path} failed` messages per FR-001 (partial)
