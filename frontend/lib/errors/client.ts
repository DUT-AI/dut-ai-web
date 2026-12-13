'use client'

import { ACTION_LABELS, ERROR_MESSAGES, toastIdForCategory } from './catalog'
import {
  defaultRequiresReauth,
  defaultRetryable,
  ensureSafeMessage,
  httpStatusToCategory,
  isUserSafeMessage,
} from './sanitizer'
import type { ErrorCategory, UserFacingErrorNotice } from './types'
import { isErrorCategory } from './types'

export interface ReauthActionDescriptor {
  requiresReauth: true
  label: string
  href: string
}

export interface ToastOptions {
  id: string
  duration?: number
}

interface ErrorEnvelope {
  error?: unknown
  message?: unknown
  detail?: unknown
  category?: unknown
  retryable?: unknown
  requiresReauth?: unknown
  warnings?: unknown
  status_code?: unknown
}

function firstString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return undefined
}

function safeWarnings(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => isUserSafeMessage(item)).map((item) => item.trim())
}

/**
 * Parses any known backend/action envelope (Next.js route, FastAPI, auth envelope)
 * into a sanitized notice. Unknown/technical messages fall back to catalog copy.
 */
export function noticeFromErrorPayload(body: unknown, status = 500): UserFacingErrorNotice {
  const envelope: ErrorEnvelope =
    body && typeof body === 'object' ? (body as ErrorEnvelope) : { message: body }

  const statusFromBody = typeof envelope.status_code === 'number' ? envelope.status_code : status
  const category = isErrorCategory(envelope.category)
    ? envelope.category
    : httpStatusToCategory(statusFromBody)

  const candidate = firstString(envelope.error, envelope.message, envelope.detail)
  const message = ensureSafeMessage(candidate, category)
  const warnings = safeWarnings(envelope.warnings)

  return {
    category,
    message,
    retryable:
      typeof envelope.retryable === 'boolean' ? envelope.retryable : defaultRetryable(category),
    requiresReauth:
      category === 'AUTH_EXPIRED' ||
      (typeof envelope.requiresReauth === 'boolean'
        ? envelope.requiresReauth
        : defaultRequiresReauth(category)),
    ...(warnings.length > 0 ? { warnings } : {}),
  }
}

/** Reads and sanitizes an error payload from a fetch Response-like object. */
export async function parseErrorResponse(response: {
  status: number
  json: () => Promise<unknown>
}): Promise<UserFacingErrorNotice> {
  let body: unknown = null
  try {
    body = await response.json()
  } catch {
    body = null
  }
  return noticeFromErrorPayload(body, response.status)
}

/**
 * Converts a Server Action result into a notice (null on success). Accepts any
 * action result shape: failures are identified by a non-empty `error` string.
 */
export function noticeFromActionResult(result: unknown): UserFacingErrorNotice | null {
  if (!result || typeof result !== 'object') return null

  const record = result as {
    error?: unknown
    category?: unknown
    retryable?: unknown
    requiresReauth?: unknown
    warnings?: unknown
  }

  if (typeof record.error !== 'string' || !record.error.trim()) return null

  const category: ErrorCategory = isErrorCategory(record.category)
    ? record.category
    : 'INTERNAL_ERROR'

  const warnings = safeWarnings(record.warnings)
  return {
    category,
    message: ensureSafeMessage(record.error, category),
    retryable:
      typeof record.retryable === 'boolean' ? record.retryable : defaultRetryable(category),
    requiresReauth: defaultRequiresReauth(category) || record.requiresReauth === true,
    ...(warnings.length > 0 ? { warnings } : {}),
  }
}

/** Stable options for `toast.error(message, options)` to deduplicate by category. */
export function toastOptionsForNotice(notice: UserFacingErrorNotice): ToastOptions {
  return {
    id: toastIdForCategory(notice.category),
  }
}

/** Client-side convenience used by upload/import flows. */
export async function showErrorNoticeToast(notice: UserFacingErrorNotice): Promise<void> {
  try {
    const { toast } = await import('sonner')
    toast.error(notice.message, toastOptionsForNotice(notice))
  } catch {
    // Never let a toast failure mask the original error handling.
  }
}

/** Payload for the "Đăng nhập lại" action shown when a session expires. */
export function reauthActionDescriptor(redirectTo?: string): ReauthActionDescriptor {
  const href =
    redirectTo && redirectTo.startsWith('/')
      ? `/admin/login?redirect=${encodeURIComponent(redirectTo)}`
      : '/admin/login'

  return {
    requiresReauth: true,
    label: ACTION_LABELS.reauth,
    href,
  }
}

export function shouldPromptReauth(notice: UserFacingErrorNotice | null): boolean {
  return Boolean(notice && notice.category === 'AUTH_EXPIRED')
}

/** Safe fallback copy for client-side network failures (fetch rejections). */
export function connectionErrorNotice(): UserFacingErrorNotice {
  return {
    category: 'SERVICE_UNAVAILABLE',
    message: ERROR_MESSAGES.SERVICE_UNAVAILABLE,
    retryable: true,
    requiresReauth: false,
  }
}

/** Re-throws Next.js internal redirect signals caught inside client action wrappers. */
export function rethrowIfNextRedirect(error: unknown): void {
  if (error && typeof error === 'object' && 'digest' in error) {
    const digest = (error as { digest?: unknown }).digest
    if (typeof digest === 'string' && digest.startsWith('NEXT_REDIRECT')) {
      throw error
    }
  }
}
