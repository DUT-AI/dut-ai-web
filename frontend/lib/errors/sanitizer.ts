import { ERROR_MESSAGES, REAUTH_CATEGORIES, RETRYABLE_CATEGORIES } from './catalog'
import type {
  ActionFailure,
  DiagnosticErrorRecord,
  DiagnosticLayer,
  ErrorCategory,
  UserFacingErrorNotice,
} from './types'
import { isErrorCategory } from './types'

const TECHNICAL_PATTERNS: RegExp[] = [
  /\bminio\b/i,
  /\bpostgres(?:ql)?\b/i,
  /\bdrizzle\b/i,
  /\bredis\b/i,
  /\bundici\b/i,
  /\bs3\b/i,
  /\bsql\b/i,
  /\bsqlstate\b/i,
  /\bstack\s*trace\b/i,
  /\btypeerror\b/i,
  /\breferenceerror\b/i,
  /\bsyntaxerror\b/i,
  /\bunexpected (token|identifier)\b/i,
  /\bcannot read propert(y|ies)\b/i,
  /\bfetch failed\b/i,
  /\bsocket hang up\b/i,
  /\b(xml parse error|invalid xml)\b/i,
  /\be(?:timeout|timedout|connrefused|connreset|notfound|pipe)\b/i,
  /\bund_err_[a-z_]+\b/i,
  /\bhttp\s*[45]\d{2}\b/i,
  /\bstatus\s*[:=]?\s*[45]\d{2}\b/i,
  /^\s*at\s+[^\n]+\(/m,
]

const ENGLISH_TECHNICAL_PATTERN =
  /\b(failed|failure|unauthorized|forbidden|not found|invalid|required|internal server error|upload failed|timeout|timed out|cannot|can't|couldn't|error|exception|missing|unsupported)\b/i

/** Uppercase machine codes such as FORBIDDEN_CONTENT_ROLE_REQUIRED or ERR_UPLOAD_500. */
const MACHINE_CODE_PATTERN = /\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b/

const SENSITIVE_KEY_PATTERN =
  /(password|passwd|pwd|token|access[_-]?token|refresh[_-]?token|authorization|cookie|api[_-]?key|secret|credential)(["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;&}\]]+)/gi

/**
 * Masks credentials in free-form diagnostic text. Safe to call on messages, URLs,
 * headers and stack traces before they are written to container logs.
 */
export function redactSensitive(input: unknown): string {
  if (input === null || input === undefined) return ''

  let text: string
  if (typeof input === 'string') {
    text = input
  } else if (input instanceof Error) {
    text = input.stack || input.message || String(input)
  } else {
    try {
      text = JSON.stringify(input)
    } catch {
      text = String(input)
    }
  }

  return text
    .replace(/(cookie\s*[:=]\s*)[^\n]+/gi, '$1***')
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1***')
    .replace(/(Basic\s+)[A-Za-z0-9+/=]+/gi, '$1***')
    .replace(SENSITIVE_KEY_PATTERN, (_match, key: string, separator: string) => {
      return `${key}${separator}***`
    })
}

/**
 * True when a message is safe to display to an end user: no infrastructure names,
 * stack frames, machine codes, or raw English technical error fragments.
 */
export function isUserSafeMessage(message: unknown): message is string {
  if (typeof message !== 'string') return false

  const trimmed = message.trim()
  if (!trimmed || trimmed.length > 500) return false

  if (TECHNICAL_PATTERNS.some((pattern) => pattern.test(trimmed))) return false
  if (MACHINE_CODE_PATTERN.test(trimmed)) return false
  if (ENGLISH_TECHNICAL_PATTERN.test(trimmed)) return false

  return true
}

/** Returns the message when safe, otherwise the canonical catalog fallback. */
export function ensureSafeMessage(message: unknown, category: ErrorCategory): string {
  return isUserSafeMessage(message) ? message.trim() : ERROR_MESSAGES[category]
}

export function defaultRetryable(category: ErrorCategory): boolean {
  return RETRYABLE_CATEGORIES.has(category)
}

export function defaultRequiresReauth(category: ErrorCategory): boolean {
  return REAUTH_CATEGORIES.has(category)
}

export function httpStatusToCategory(status: number): ErrorCategory {
  if (status === 401) return 'AUTH_EXPIRED'
  if (status === 403) return 'FORBIDDEN'
  if (status === 404) return 'NOT_FOUND'
  if (status === 400 || status === 409 || status === 413 || status === 415 || status === 422) {
    return 'VALIDATION_ERROR'
  }
  if (status === 408 || status === 425 || status === 429) return 'SERVICE_UNAVAILABLE'
  if (status === 502 || status === 503 || status === 504) return 'SERVICE_UNAVAILABLE'
  if (status >= 500) return 'INTERNAL_ERROR'
  return 'VALIDATION_ERROR'
}

function numericStatusOf(value: unknown): number | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>

  for (const key of ['status', 'statusCode', 'httpStatusCode']) {
    const candidate = record[key]
    if (typeof candidate === 'number' && Number.isFinite(candidate)) return candidate
  }

  const metadata = record.$metadata
  if (metadata && typeof metadata === 'object') {
    const candidate = (metadata as Record<string, unknown>).httpStatusCode
    if (typeof candidate === 'number' && Number.isFinite(candidate)) return candidate
  }

  const response = record.response
  if (response && typeof response === 'object') {
    const candidate = (response as Record<string, unknown>).status
    if (typeof candidate === 'number' && Number.isFinite(candidate)) return candidate
  }

  return null
}

function isAbortOrTimeout(error: unknown): boolean {
  if (!error) return false
  if (typeof error === 'object') {
    const name = (error as { name?: unknown }).name
    if (name === 'AbortError' || name === 'TimeoutError') return true
  }
  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : String((error as any)?.message ?? error)
  return /abort|timeout|timed out|etimedout/i.test(message)
}

function isNetworkFailure(error: unknown): boolean {
  const code = typeof error === 'object' && error ? (error as { code?: unknown }).code : undefined
  if (
    typeof code === 'string' &&
    /^(E(TIMEDOUT|CONNREFUSED|CONNRESET|NOTFOUND|PIPE|AI_AGAIN|HOSTUNREACH|NETUNREACH)|UND_ERR_[A-Z_]+)$/.test(
      code
    )
  ) {
    return true
  }

  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : String((error as any)?.message ?? error)
  return /fetch failed|socket hang up|network error|networkerror|connection refused|connection reset|dns lookup failed|getaddrinfo/i.test(
    message
  )
}

/**
 * Maps an unknown error to the canonical taxonomy. Raw `Error.message` values are
 * never used here — classification only decides which safe catalog copy to show.
 */
export function classifyError(
  error: unknown,
  fallbackCategory: ErrorCategory = 'INTERNAL_ERROR'
): ErrorCategory {
  if (error instanceof SafeUserError) return error.category
  if (isErrorCategory((error as { category?: unknown })?.category)) {
    return (error as { category: ErrorCategory }).category
  }

  if (isAbortOrTimeout(error) || isNetworkFailure(error)) return 'SERVICE_UNAVAILABLE'

  const status = numericStatusOf(error)
  if (status !== null) return httpStatusToCategory(status)

  const code = typeof error === 'object' && error ? (error as { code?: unknown }).code : undefined
  if (code === '23505' || code === 1062) return 'VALIDATION_ERROR'

  const name =
    typeof error === 'object' && error ? String((error as { name?: unknown }).name ?? '') : ''
  if (/PostgresError|QueryFailedError|SqliteError/i.test(name)) return 'INTERNAL_ERROR'

  return fallbackCategory
}

export interface SafeUserErrorOptions {
  category: ErrorCategory
  message?: string
  retryable?: boolean
  requiresReauth?: boolean
  warnings?: string[]
  originalError?: unknown
  upstreamTarget?: string
}

/**
 * An error that is explicitly approved for display. Only this type (and validated
 * Vietnamese strings from route handlers) may reach the UI.
 */
export class SafeUserError extends Error {
  readonly category: ErrorCategory
  readonly retryable: boolean
  readonly requiresReauth: boolean
  readonly warnings?: string[]
  readonly originalError?: unknown
  readonly upstreamTarget?: string

  constructor(options: SafeUserErrorOptions) {
    super(ensureSafeMessage(options.message, options.category))
    this.name = 'SafeUserError'
    this.category = options.category
    this.retryable = options.retryable ?? defaultRetryable(options.category)
    this.requiresReauth = options.requiresReauth ?? defaultRequiresReauth(options.category)
    this.warnings = options.warnings
    this.originalError = options.originalError
    this.upstreamTarget = options.upstreamTarget
  }
}

export function isSafeUserError(error: unknown): error is SafeUserError {
  return error instanceof SafeUserError
}

export function createServiceUnavailableError(
  message: string,
  options: { originalError?: unknown; upstreamTarget?: string } = {}
): SafeUserError {
  return new SafeUserError({
    category: 'SERVICE_UNAVAILABLE',
    message,
    originalError: options.originalError,
    upstreamTarget: options.upstreamTarget,
  })
}

export interface NoticeFromMessageOptions {
  category?: ErrorCategory
  retryable?: boolean
  requiresReauth?: boolean
  warnings?: string[]
  /** When true, always use the canonical catalog copy (ignores the candidate message). */
  forceFallback?: boolean
}

/**
 * Builds a sanitized notice from an HTTP status + a candidate message. Unsafe
 * messages are replaced with canonical Vietnamese copy.
 */
export function noticeFromMessage(
  message: unknown,
  status = 500,
  options: NoticeFromMessageOptions = {}
): UserFacingErrorNotice {
  const category = options.category ?? httpStatusToCategory(status)
  const safeWarnings = (options.warnings ?? [])
    .filter((warning) => isUserSafeMessage(warning))
    .map((warning) => warning.trim())

  return {
    category,
    message: options.forceFallback
      ? ERROR_MESSAGES[category]
      : ensureSafeMessage(message, category),
    retryable: options.retryable ?? defaultRetryable(category),
    requiresReauth: options.requiresReauth ?? defaultRequiresReauth(category),
    ...(safeWarnings.length > 0 ? { warnings: safeWarnings } : {}),
  }
}

export interface NoticeFromErrorOptions {
  fallbackCategory?: ErrorCategory
  safeMessage?: string
  upstreamTarget?: string
}

/** Converts any thrown value into a safe notice (without logging). */
export function toUserFacingNotice(
  error: unknown,
  options: NoticeFromErrorOptions = {}
): UserFacingErrorNotice {
  if (error instanceof SafeUserError) {
    return {
      category: error.category,
      message: ensureSafeMessage(error.message, error.category),
      retryable: error.retryable,
      requiresReauth: error.requiresReauth,
      ...(error.warnings && error.warnings.length > 0 ? { warnings: error.warnings } : {}),
    }
  }

  const category = classifyError(error, options.fallbackCategory ?? 'INTERNAL_ERROR')
  return {
    category,
    message: options.safeMessage
      ? ensureSafeMessage(options.safeMessage, category)
      : ERROR_MESSAGES[category],
    retryable: defaultRetryable(category),
    requiresReauth: defaultRequiresReauth(category),
  }
}

function causeNameOf(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined
  const name = (error as { name?: unknown }).name
  if (typeof name === 'string' && name) return name
  return error.constructor?.name
}

function causeMessageOf(error: unknown): string {
  if (typeof error === 'string') return error
  if (error instanceof Error) return error.message || error.name
  if (error === null || error === undefined) return 'Unknown error'
  try {
    return JSON.stringify(error)
  } catch {
    return String(error)
  }
}

export interface DiagnosticRecordParams {
  layer: DiagnosticLayer
  actionOrRoute: string
  category: ErrorCategory
  error?: unknown
  causeMessage?: string
  upstreamTarget?: string
}

/**
 * Builds the internal-only diagnostic record with credentials redacted.
 * This record must never be serialized into a user-facing response.
 */
export function createDiagnosticErrorRecord(params: DiagnosticRecordParams): DiagnosticErrorRecord {
  const error = params.error
  const stack =
    error instanceof Error && typeof error.stack === 'string'
      ? redactSensitive(error.stack)
      : undefined

  return {
    timestamp: new Date().toISOString(),
    layer: params.layer,
    actionOrRoute: params.actionOrRoute,
    category: params.category,
    ...(params.upstreamTarget ? { upstreamTarget: params.upstreamTarget } : {}),
    ...(causeNameOf(error) ? { causeName: causeNameOf(error) } : {}),
    causeMessage: redactSensitive(
      params.causeMessage ?? (error !== undefined ? causeMessageOf(error) : 'Unknown error')
    ),
    ...(stack ? { stack } : {}),
  }
}

/** Writes a redacted diagnostic record to container logs (stdout/stderr). */
export function logDiagnosticError(record: DiagnosticErrorRecord): void {
  try {
    console.error('[error-diagnostic]', JSON.stringify(record))
  } catch {
    console.error('[error-diagnostic]', record.causeMessage)
  }
}

export interface HandleServerErrorOptions extends Omit<DiagnosticRecordParams, 'category'> {
  category?: ErrorCategory
  fallbackCategory?: ErrorCategory
  safeMessage?: string
}

/**
 * Logs a full redacted diagnostic record on the server and returns the sanitized
 * notice that is safe to send to the client.
 */
export function handleServerError(options: HandleServerErrorOptions): UserFacingErrorNotice {
  const category =
    options.error instanceof SafeUserError
      ? options.error.category
      : (options.category ??
        classifyError(options.error, options.fallbackCategory ?? 'INTERNAL_ERROR'))

  logDiagnosticError(
    createDiagnosticErrorRecord({
      layer: options.layer,
      actionOrRoute: options.actionOrRoute,
      category,
      error: options.error,
      causeMessage: options.causeMessage,
      upstreamTarget: options.upstreamTarget,
    })
  )

  return toUserFacingNotice(options.error, {
    fallbackCategory: category,
    safeMessage: options.safeMessage,
  })
}

/** Convenience helper for Server Action catch blocks. */
export function actionFailureFromError(
  error: unknown,
  options: Omit<HandleServerErrorOptions, 'error'> & { fallbackCategory?: ErrorCategory }
): ActionFailure {
  const notice = handleServerError({ ...options, error })
  return {
    error: notice.message,
    category: notice.category,
    retryable: notice.retryable,
    requiresReauth: notice.requiresReauth,
    ...(notice.warnings ? { warnings: notice.warnings } : {}),
  }
}
