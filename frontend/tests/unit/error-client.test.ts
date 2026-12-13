import test from 'node:test'
import assert from 'node:assert/strict'
import { ERROR_MESSAGES, toastIdForCategory } from '../../lib/errors/catalog'
import {
  noticeFromActionResult,
  noticeFromErrorPayload,
  parseErrorResponse,
  reauthActionDescriptor,
  toastOptionsForNotice,
} from '../../lib/errors/client'

test('unknown English API errors become friendly INTERNAL_ERROR notices', () => {
  const notice = noticeFromErrorPayload({ error: 'Failed to fetch blogs' }, 500)

  assert.equal(notice.category, 'INTERNAL_ERROR')
  assert.equal(notice.message, ERROR_MESSAGES.INTERNAL_ERROR)
  assert.equal(notice.retryable, true)
  assert.equal(notice.requiresReauth, false)
})

test('401 responses require re-authentication with Vietnamese guidance', () => {
  const notice = noticeFromErrorPayload({ error: 'Unauthorized' }, 401)

  assert.equal(notice.category, 'AUTH_EXPIRED')
  assert.equal(notice.requiresReauth, true)
  assert.equal(notice.message, ERROR_MESSAGES.AUTH_EXPIRED)
})

test('auth envelope parses 503 service outages', async () => {
  const notice = await parseErrorResponse({
    status: 503,
    json: async () => ({
      is_success: false,
      status_code: 503,
      message: 'Không thể kết nối tới máy chủ xác thực lúc này. Vui lòng thử lại sau ít phút.',
      category: 'SERVICE_UNAVAILABLE',
    }),
  })

  assert.equal(notice.category, 'SERVICE_UNAVAILABLE')
  assert.equal(notice.requiresReauth, false)
  assert.equal(notice.retryable, true)
  assert.match(notice.message, /Không thể kết nối/)
})

test('validation payloads preserve actionable Vietnamese messages', () => {
  const notice = noticeFromErrorPayload(
    {
      error: 'Chỉ hỗ trợ ảnh JPEG, PNG, GIF, WebP hoặc AVIF.',
      category: 'VALIDATION_ERROR',
    },
    415
  )

  assert.equal(notice.category, 'VALIDATION_ERROR')
  assert.equal(notice.message, 'Chỉ hỗ trợ ảnh JPEG, PNG, GIF, WebP hoặc AVIF.')
  assert.equal(notice.retryable, false)
})

test('toast options deduplicate by category', () => {
  const first = noticeFromErrorPayload({ error: 'Failed A' }, 500)
  const second = noticeFromErrorPayload({ error: 'Failed B' }, 500)

  const firstOptions = toastOptionsForNotice(first)
  const secondOptions = toastOptionsForNotice(second)

  assert.equal(firstOptions.id, secondOptions.id)
  assert.equal(firstOptions.id, toastIdForCategory('INTERNAL_ERROR'))
})

test('action failures become notices and success results return null', () => {
  const failure = noticeFromActionResult({
    error: 'Bạn không có quyền thực hiện hành động này.',
    category: 'FORBIDDEN',
  })
  assert.ok(failure)
  assert.equal(failure.category, 'FORBIDDEN')
  assert.equal(failure.requiresReauth, false)

  assert.equal(noticeFromActionResult({ success: true }), null)
  assert.equal(noticeFromActionResult(null), null)
})

test('reauth descriptor points to the admin login page', () => {
  const descriptor = reauthActionDescriptor('/admin/blogs/new')

  assert.equal(descriptor.requiresReauth, true)
  assert.equal(descriptor.label, 'Đăng nhập lại')
  assert.match(descriptor.href, /^\/admin\/login\?redirect=/)
})
