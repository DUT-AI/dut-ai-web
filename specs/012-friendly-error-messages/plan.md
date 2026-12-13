# Implementation Plan: Friendly User-Facing Error Messages

**Branch**: `012-friendly-error-messages` | **Date**: 2026-12-13 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/012-friendly-error-messages/spec.md`

## Summary

Eliminate raw backend, database, storage, and upstream service error leaks across both public routes and the `/admin` management portal by introducing a unified sanitization boundary (`SafeUserError` + `ErrorCategory` Vietnamese catalog in Next.js, and global FastAPI exception handlers in Python). Unexpected technical errors (including external SSO/member-directory `ETIMEDOUT` and MinIO/S3 failures) are masked into polite Vietnamese notices with zero error or reference codes shown on screen, while full redacted diagnostics are logged privately on the server. User-correctable input, permission, and expired-session errors preserve friendly Vietnamese guidance and retain unsaved form inputs with a direct re-authentication prompt.

## Technical Context

**Language/Version**: TypeScript 5.9 / Node.js 22 (Next.js App Router) and Python 3.12+ (FastAPI)

**Primary Dependencies**: Next.js `^16.3.1`, React `19.2.4`, Drizzle ORM `^0.45.2`, Zod `^4.6.7`, Sonner `^2.0.8`, `@aws-sdk/client-s3` (MinIO), Redis `^5.12.1`; FastAPI `>=0.129.0`, Pydantic `>=2.12.5`, Loguru `>=0.7.3`, SQLAlchemy `>=2.0.46`, MinIO `>=7.2.20`

**Storage**: PostgreSQL 16 + Redis 7 + MinIO/S3 (no schema migrations required; existing storage/caches unchanged)

**Testing**: Node.js `tsx --test` (`test:unit`, `test:integration`), Playwright (`test:e2e`), ESLint + Prettier + `tsc --noEmit`; Python `pytest` (optional/new unit tests for FastAPI handlers)

**Target Platform**: Linux Docker containers (`dut-ai-web-frontend` & `dut-ai-web-backend`) behind Cloudflare/Coolify proxy

**Project Type**: Full-stack web application (`frontend/` Next.js SSR + API routes + Server Actions; `backend/` FastAPI REST service)

**Performance Goals**: Zero added network round-trips; in-memory synchronous error classification (< 1 ms overhead per failed request); bounded external fetch timeouts (6–8s via `AbortSignal.timeout`)

**Constraints**:
- Must preserve backward compatibility of existing API shapes (`{ error }` in `errorResponse`, `{ is_success, status_code, message, data }` in `/api/auth/me`, `{ detail }` in FastAPI)
- Must NOT display any error code, reference ID, stack trace, or internal infrastructure name (`MinIO`, `PostgreSQL`, `Drizzle`, `Redis`, `undici`, `ETIMEDOUT`) in the UI
- Must preserve unsaved form data on interactive failures including `AUTH_EXPIRED` (`401`)
- Must redact credentials/tokens/passwords from internal diagnostic logs

**Scale/Scope**: ~25 Next.js API route handlers, 7 Server Action modules, external clients (`auth-sso`, `manage-users`, `minio`), client forms/contexts in `frontend/`, App Router error boundaries (`error.tsx`, `global-error.tsx`, `admin/error.tsx`), and FastAPI global handlers in `backend/`

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Pre-Design Check | Post-Design Re-Check | Notes |
|---|---|---|---|
| **I. Architecture & Separation of Concerns** | PASS | PASS | Sanitization layer sits cleanly at API/Action/FastAPI boundaries (`frontend/lib/errors/`, `backend/app/core/exceptions.py`), keeping DB queries and services decoupled from presentation. |
| **II. RBAC & Identity-First Security** | PASS | PASS | Distinguishes `AUTH_EXPIRED` (`401`) from `FORBIDDEN` (`403`) without loosening server/client RBAC checks or exposing token validation internals. |
| **III. Clean Code & Modern Standards** | PASS | PASS | Central catalog + `SafeUserError` eliminates duplicated ad-hoc `catch` formatting (DRY); typed `ActionResult` & Zod boundary validation; respects React 19 & UI styling rules (no purple ban violations in error boundaries). |
| **IV. Verification, Testing & Quality Gates** | PASS | PASS | Covered by unit tests (error classifier/sanitizer/redaction), integration tests (`/api/auth/me`, API routes, Server Actions), and Playwright/E2E verification scenarios in `quickstart.md`. |
| **V. Resilience, Observability & Performance** | PASS | PASS | Adds explicit `AbortSignal.timeout` where missing (`loginAdminAction`), separates upstream `503` outages from `401` auth failures, adds App Router error boundaries, and records full redacted diagnostics internally. |

## Project Structure

### Documentation (this feature)

```text
specs/012-friendly-error-messages/
├── spec.md                              # Feature specification + Clarifications
├── plan.md                              # This file (/speckit-plan output)
├── research.md                          # Phase 0 audit & architectural decisions
├── data-model.md                        # Phase 1 error taxonomy & diagnostic entities
├── quickstart.md                        # Phase 1 end-to-end validation guide
├── checklists/
│   └── requirements.md                  # Spec quality checklist (16/16 passed)
└── contracts/
    └── error-response-contract.md       # Cross-layer error response & UI contracts
```

### Source Code (repository root)

```text
backend/
├── app/
│   ├── main.py                          # Register global FastAPI exception handlers
│   ├── core/
│   │   ├── exceptions.py                # [NEW] AppUserError, ErrorCategory, Vietnamese messages, handlers
│   │   └── base_service.py              # Use friendly Vietnamese / AppUserError messages
│   └── v1/
│       └── media/
│           └── service.py               # Replace raw English HTTPException details with AppUserError
└── tests/                               # [NEW] Unit tests for FastAPI global error handlers

frontend/
├── lib/
│   ├── errors/                          # [NEW] Shared full-stack frontend error boundary module
│   │   ├── types.ts                     # ErrorCategory, UserFacingErrorNotice, ActionResult
│   │   ├── catalog.ts                   # Canonical Vietnamese messages & category defaults
│   │   ├── sanitizer.ts                 # SafeUserError, error classifier, log redaction helper
│   │   └── client.ts                    # Client fetch/action parser, toast deduplication, reauth prompt
│   ├── cors.ts                          # Integrate sanitizer into errorResponse()
│   ├── auth-sso.ts                      # Distinguish upstream timeout/5xx vs invalid token
│   └── manage-users.ts                  # Throw typed upstream error when stale cache unavailable
├── app/
│   ├── error.tsx                        # [NEW] Public root App Router error boundary (Vietnamese)
│   ├── global-error.tsx                 # [NEW] Root layout fallback error boundary (Vietnamese)
│   ├── admin/
│   │   ├── error.tsx                    # [NEW] Admin portal error boundary (Vietnamese)
│   │   ├── actions.ts                   # Sanitize loginAdminAction + add AbortSignal.timeout
│   │   ├── blogs/actions.ts             # Sanitize save/delete blog actions
│   │   ├── events/actions.ts            # Sanitize event actions
│   │   ├── generations/actions.ts       # Sanitize generation actions
│   │   ├── introductions/actions.ts     # Sanitize introduction actions
│   │   ├── keywords/actions.ts          # Sanitize keyword actions
│   │   └── projects/actions.ts          # Sanitize project actions
│   └── api/
│       ├── auth/me/route.ts             # Return 503 SERVICE_UNAVAILABLE vs 401 AUTH_EXPIRED
│       ├── upload/route.ts              # Remove raw MinIO/error.message leaks
│       ├── admin/blogs/import-notion/route.ts # Remove raw ZIP/MinIO leaks, keep safe warnings
│       └── [domain routes]/route.ts     # Normalize remaining English/raw errorResponse calls
├── features/
│   ├── auth/context/SsoAuthContext.tsx  # Replace raw err.message with friendly Vietnamese notice
│   └── [admin forms & uploaders]        # Handle requiresReauth (preserve draft + reauth prompt) & sanitized errors
└── tests/
    ├── unit/                            # [NEW] error-sanitizer.test.ts, error-client.test.ts
    └── integration/                     # Update/add API route & action error-masking tests
```

**Structure Decision**: Retain the existing decoupled two-project layout (`backend/` FastAPI + `frontend/` Next.js vertical-slice architecture). Place shared error taxonomy and sanitization helpers in `frontend/lib/errors/` and `backend/app/core/exceptions.py` so every feature slice and route handler uses a single authoritative boundary without cross-feature coupling.

## Complexity Tracking

> No Constitution violations; table omitted as no exceptions require justification.
