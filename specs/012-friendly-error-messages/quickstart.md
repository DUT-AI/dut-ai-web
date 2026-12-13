# Quickstart Validation Guide: Friendly User-Facing Error Messages

**Feature**: `012-friendly-error-messages` | **Date**: 2026-12-13 | **Spec**: [spec.md](../spec.md)

Use these validation scenarios after implementation to verify every requirement in [spec.md](./spec.md) and [error-response-contract.md](./contracts/error-response-contract.md).

## Prerequisites

- Frontend dependencies installed (`cd frontend && npm ci`)
- Backend virtual environment ready (`cd backend && uv sync` or `.venv` active)
- Database & Redis available for integration/E2E runs (or mocked unit/integration test runners)

---

## 1. Automated Quality Gates

### Frontend Unit & Integration Tests
```bash
cd frontend
npm run lint
npx tsc --noEmit
npm run test:unit
npm run test:integration
```
**Expected**:
- Unit tests verify error classification, safe-message allowlist vs. raw technical error masking (e.g., `ETIMEDOUT`, `PostgresError`, `MinIO` strings, `TypeError: fetch failed`), credential redaction in internal logs, and zero technical/reference codes in user-facing output.
- Integration tests verify `GET /api/auth/me` returns `401` on invalid/missing token and `503` with friendly Vietnamese message when SSO IdP times out; upload/import/CRUD API routes and Server Actions mask unexpected failures.

### Backend Validation (FastAPI)
```bash
cd backend
uv run pytest
```
*(If running manual smoke check via `uvicorn app.main:app`, test invalid upload/payload and simulated exception).*

**Expected**:
- Unhandled exceptions, validation errors, and storage errors return Vietnamese `detail`/`message` + `category` without Python tracebacks or English internal strings.

---

## 2. End-to-End Verification Scenarios

### Scenario A: Unexpected Backend / Storage Failure During Form Submission (`SC-001`, `SC-004`)
1. Open `/admin/blogs/new` (or `/admin/portfolio`), fill out form fields (title, markdown content, etc.).
2. Simulate a backend/storage outage (e.g., stop storage or force DB write error).
3. Submit the form or upload an image.
4. **Verify**:
   - The UI shows a polite Vietnamese error notice (e.g., `"Hệ thống đang gặp sự cố tạm thời..."`) with **no** `MinIO`, SQL/Drizzle, stack trace, or reference/error code on screen.
   - All text typed into the form remains intact for immediate retry.
   - Server container logs contain the full `DiagnosticErrorRecord` (timestamp, route/action, technical cause).

### Scenario B: Expired Session During Editing (`FR-003`, `FR-005`, `SC-004`)
1. Open `/admin/blogs/new` or `/admin/portfolio` and enter unsaved content.
2. Expire or clear the session cookie in DevTools (simulating expired session).
3. Click Save or Upload.
4. **Verify**:
   - Page does **not** abruptly redirect away and discard the unsaved form inputs.
   - A friendly Vietnamese notice informs the user their session expired and provides a **"Đăng nhập lại"** action link/button.

### Scenario C: Upstream Service Timeout (`ETIMEDOUT` on SSO / Member Directory) (`FR-002`, `FR-003`)
1. Simulate unreachable `DUTAI_MANAGE_API_URL` / `DUT_MANAGER_USERS_URL` (timeout).
2. Attempt admin login (`/admin/login`) or trigger `/api/auth/me`.
3. **Verify**:
   - User sees a friendly Vietnamese message explaining the connection to the authentication/management service is temporarily unavailable and advising retry—never `"fetch failed"` or `"ETIMEDOUT"`.
   - Internal server logs record the `ETIMEDOUT` details with credentials/passwords/tokens redacted.

### Scenario D: User-Correctable Validation & Page Not Found (`FR-003`, `SC-002`)
1. Upload a non-PDF file to CV uploader or submit missing required fields in blog/portfolio form.
2. Visit a non-existent blog slug or member username.
3. **Verify**:
   - Specific, friendly Vietnamese guidance tells the user what to fix (e.g., file format/size limit, required field) or provides navigation back from the not-found page.

### Scenario E: Page-Level Render Crash (`error.tsx` / `global-error.tsx`)
1. Trigger an uncaught server-component render error on a public route and an `/admin` route.
2. **Verify**:
   - Friendly Vietnamese error boundary page renders with **"Thử lại"** and **"Về trang chủ"** actions, with zero stack traces, technical errors, or error digests visible.
