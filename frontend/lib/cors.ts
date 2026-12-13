import { NextResponse } from 'next/server'
import { ERROR_MESSAGES } from './errors/catalog'
import {
  handleServerError,
  noticeFromMessage,
  type NoticeFromMessageOptions,
} from './errors/sanitizer'
import type { ErrorCategory, UserFacingErrorNotice } from './errors/types'

export function corsHeaders(requestOrigin?: string | null) {
  let allowOrigin = '*'
  const isAllowedSubdomain =
    requestOrigin &&
    (requestOrigin.endsWith('.dutai.io.vn') ||
      requestOrigin === 'https://dutai.io.vn' ||
      requestOrigin.startsWith('http://localhost:') ||
      requestOrigin.startsWith('http://127.0.0.1:'))

  if (isAllowedSubdomain && requestOrigin) {
    allowOrigin = requestOrigin
  }

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, X-API-Key, Cookie, x-dev-access-token',
    'Access-Control-Allow-Credentials': 'true',
  }
}

export function jsonResponse(data: unknown, status = 200, origin?: string | null) {
  return NextResponse.json(data, {
    status,
    headers: corsHeaders(origin),
  })
}

/**
 * Sanitized error payload. Preserves the legacy `{ error }` property while adding
 * `category`, `retryable` and `requiresReauth` for the client parser.
 *
 * 5xx responses always use canonical Vietnamese fallback copy so raw technical
 * messages can never leak even if a caller passes one by mistake.
 */
export function errorResponse(
  message: string,
  status = 500,
  origin?: string | null,
  options: NoticeFromMessageOptions = {}
) {
  const notice = noticeFromMessage(message, status, {
    ...options,
    forceFallback: status >= 500 || options.forceFallback === true,
  })
  return noticeResponse(notice, status, origin)
}

export function noticeResponse(
  notice: UserFacingErrorNotice,
  status: number,
  origin?: string | null
) {
  return NextResponse.json(
    {
      error: notice.message,
      category: notice.category,
      retryable: notice.retryable,
      requiresReauth: notice.requiresReauth,
      ...(notice.warnings && notice.warnings.length > 0 ? { warnings: notice.warnings } : {}),
    },
    {
      status,
      headers: corsHeaders(origin),
    }
  )
}

/** Canonical unexpected-failure response (HTTP 500, INTERNAL_ERROR). */
export function serverErrorResponse(origin?: string | null) {
  return noticeResponse(
    noticeFromMessage(ERROR_MESSAGES.INTERNAL_ERROR, 500, {
      category: 'INTERNAL_ERROR',
      forceFallback: true,
    }),
    500,
    origin
  )
}

/** Canonical upstream/timeout response (HTTP 503, SERVICE_UNAVAILABLE). */
export function serviceUnavailableResponse(origin?: string | null, message?: string) {
  return noticeResponse(
    noticeFromMessage(message ?? ERROR_MESSAGES.SERVICE_UNAVAILABLE, 503, {
      category: 'SERVICE_UNAVAILABLE',
      forceFallback: !message,
    }),
    503,
    origin
  )
}

export interface RouteErrorOptions {
  error: unknown
  route: string
  origin?: string | null
  fallbackCategory?: ErrorCategory
  safeMessage?: string
}

/**
 * Logs a structured, redacted DiagnosticErrorRecord for a route handler failure
 * and returns the sanitized HTTP response in one step.
 */
export function handleRouteError(options: RouteErrorOptions) {
  const notice = handleServerError({
    error: options.error,
    layer: 'nextjs-api',
    actionOrRoute: options.route,
    fallbackCategory: options.fallbackCategory ?? 'INTERNAL_ERROR',
    safeMessage: options.safeMessage,
  })

  return noticeResponse(
    notice,
    notice.category === 'SERVICE_UNAVAILABLE' ? 503 : 500,
    options.origin
  )
}
