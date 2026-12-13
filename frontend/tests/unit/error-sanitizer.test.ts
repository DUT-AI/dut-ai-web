import test from 'node:test'
import assert from 'node:assert/strict'
import { ERROR_MESSAGES } from '../../lib/errors/catalog'
import {
  SafeUserError,
  classifyError,
  ensureSafeMessage,
  isUserSafeMessage,
  toUserFacingNotice,
} from '../../lib/errors/sanitizer'

test('SafeUserError keeps an approved Vietnamese message', () => {
  const error = new SafeUserError({
    category: 'VALIDATION_ERROR',
    message: 'Tiêu đề bài viết không được để trống.',
  })

  const notice = toUserFacingNotice(error)
  assert.equal(notice.category, 'VALIDATION_ERROR')
  assert.equal(notice.message, 'Tiêu đề bài viết không được để trống.')
  assert.equal(notice.requiresReauth, false)
})

test('SafeUserError masks a raw technical message', () => {
  const error = new SafeUserError({
    category: 'INTERNAL_ERROR',
    message: 'MinIO upload failed: ETIMEDOUT at put-object',
  })

  assert.equal(error.message, ERROR_MESSAGES.INTERNAL_ERROR)
})

test('raw Error messages are never forwarded to users', () => {
  const cases: unknown[] = [
    new Error('ETIMEDOUT connecting to PostgresError'),
    new Error('TypeError: fetch failed'),
    new Error('MinIO connection refused'),
    new Error('relation "blogs" does not exist'),
  ]

  for (const error of cases) {
    const notice = toUserFacingNotice(error)
    assert.ok(['INTERNAL_ERROR', 'SERVICE_UNAVAILABLE'].includes(notice.category))
    assert.equal(notice.message, ERROR_MESSAGES[notice.category])
    assert.doesNotMatch(notice.message, /minio|postgres|drizzle|undici|etimedout|failed/i)
  }
})

test('classifyError maps network/timeout errors to SERVICE_UNAVAILABLE', () => {
  const timeout = new Error('The operation was aborted due to timeout')
  timeout.name = 'TimeoutError'

  assert.equal(classifyError(timeout), 'SERVICE_UNAVAILABLE')
  assert.equal(
    classifyError({ code: 'ETIMEDOUT', message: 'socket timeout' }),
    'SERVICE_UNAVAILABLE'
  )
  assert.equal(classifyError({ name: 'AbortError' }), 'SERVICE_UNAVAILABLE')
  assert.equal(classifyError(new Error('fetch failed')), 'SERVICE_UNAVAILABLE')
})

test('classifyError maps HTTP statuses to canonical categories', () => {
  assert.equal(classifyError({ status: 401 }), 'AUTH_EXPIRED')
  assert.equal(classifyError({ status: 403 }), 'FORBIDDEN')
  assert.equal(classifyError({ status: 404 }), 'NOT_FOUND')
  assert.equal(classifyError({ status: 400 }), 'VALIDATION_ERROR')
  assert.equal(classifyError({ status: 422 }), 'VALIDATION_ERROR')
  assert.equal(classifyError({ status: 503 }), 'SERVICE_UNAVAILABLE')
  assert.equal(classifyError({ status: 500 }), 'INTERNAL_ERROR')
})

test('user-safe validation messages are preserved by ensureSafeMessage', () => {
  const message = 'Dung lượng tệp CV không được vượt quá 10MB.'
  assert.equal(isUserSafeMessage(message), true)
  assert.equal(ensureSafeMessage(message, 'VALIDATION_ERROR'), message)
})

test('technical or English messages are replaced by catalog copy', () => {
  const unsafe = [
    'Failed to fetch blogs',
    'MinIO upload failed',
    'PostgreSQL connection error',
    'FORBIDDEN_CONTENT_ROLE_REQUIRED',
    'Unexpected token at Object.<anonymous>',
  ]

  for (const message of unsafe) {
    assert.equal(isUserSafeMessage(message), false)
    assert.equal(ensureSafeMessage(message, 'INTERNAL_ERROR'), ERROR_MESSAGES.INTERNAL_ERROR)
  }
})

test('no category copy contains technical terms or reference codes', () => {
  for (const message of Object.values(ERROR_MESSAGES)) {
    assert.doesNotMatch(
      message,
      /minio|postgres|drizzle|redis|undici|etimedout|econnrefused|s3\b|\b[A-Z]{3,}_[A-Z0-9_]+/i
    )
    assert.doesNotMatch(message, /\b\d{3,}\b/)
  }
})
