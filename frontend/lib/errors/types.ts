/**
 * Shared error taxonomy for user-facing error handling.
 *
 * These types are intentionally framework-agnostic so they can be imported from
 * route handlers, Server Actions, Server Components and client components alike.
 */

export const ERROR_CATEGORIES = [
  'VALIDATION_ERROR',
  'AUTH_EXPIRED',
  'FORBIDDEN',
  'NOT_FOUND',
  'SERVICE_UNAVAILABLE',
  'INTERNAL_ERROR',
] as const

export type ErrorCategory = (typeof ERROR_CATEGORIES)[number]

/**
 * Sanitized payload that is safe to cross the server/client boundary.
 * It must never contain stack traces, infrastructure names, or error codes.
 */
export interface UserFacingErrorNotice {
  category: ErrorCategory
  message: string
  retryable: boolean
  requiresReauth: boolean
  warnings?: string[]
}

export interface ActionFailure {
  error: string
  category?: ErrorCategory
  retryable?: boolean
  requiresReauth?: boolean
  warnings?: string[]
}

/**
 * Result shape returned by Server Actions. The success branch intentionally mirrors
 * the existing `{ data }` / `{ success: true }` contracts so callers keep working.
 */
export type ActionResult<T = void> = T extends void
  ? { success?: true; data?: undefined } | ActionFailure
  : { success?: true; data: T } | ActionFailure

export type DiagnosticLayer =
  | 'nextjs-api'
  | 'nextjs-action'
  | 'nextjs-ssr'
  | 'upstream-fetch'
  | 'fastapi'

/**
 * Structured internal-only diagnostic record. Written to server logs (never to HTTP).
 */
export interface DiagnosticErrorRecord {
  timestamp: string
  layer: DiagnosticLayer
  actionOrRoute: string
  category: ErrorCategory
  upstreamTarget?: string
  causeName?: string
  causeMessage: string
  stack?: string
}

export function isErrorCategory(value: unknown): value is ErrorCategory {
  return typeof value === 'string' && (ERROR_CATEGORIES as readonly string[]).includes(value)
}
