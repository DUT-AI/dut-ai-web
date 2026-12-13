import test from 'node:test'
import assert from 'node:assert/strict'
import { GET as getBlogBySlug } from '../../app/api/blogs/by-slug/[slug]/route'
import { GET as getProjectById } from '../../app/api/projects/[id]/route'
import { GET as getPostById } from '../../app/api/posts/[id]/route'
import { errorResponse } from '../../lib/cors'
import { ERROR_MESSAGES } from '../../lib/errors/catalog'

function params<T extends Record<string, string>>(value: T): Promise<T> {
  return Promise.resolve(value)
}

test('missing blog slug returns 400 VALIDATION_ERROR with Vietnamese guidance', async () => {
  const res = await getBlogBySlug(
    new Request('http://localhost:3000/api/blogs/by-slug/') as never,
    { params: params({ slug: '' }) }
  )

  assert.equal(res.status, 400)
  const body = await res.json()
  assert.equal(body.error, 'Đường dẫn bài viết không được để trống.')
  assert.equal(body.category, 'VALIDATION_ERROR')
  assert.equal(body.retryable, false)
  assert.equal(body.requiresReauth, false)
})

test('invalid project id returns 400 VALIDATION_ERROR', async () => {
  const res = await getProjectById(
    new Request('http://localhost:3000/api/projects/not-a-number') as never,
    { params: params({ id: 'not-a-number' }) }
  )

  assert.equal(res.status, 400)
  const body = await res.json()
  assert.equal(body.error, 'Mã dự án không hợp lệ.')
  assert.equal(body.category, 'VALIDATION_ERROR')
})

test('invalid moment id returns 400 VALIDATION_ERROR', async () => {
  const res = await getPostById(new Request('http://localhost:3000/api/posts/zero') as never, {
    params: params({ id: 'zero' }),
  })

  assert.equal(res.status, 400)
  const body = await res.json()
  assert.equal(body.error, 'Mã khoảnh khắc không hợp lệ.')
  assert.equal(body.category, 'VALIDATION_ERROR')
})

test('401/403/404 responses map to their canonical categories', async () => {
  const unauthorized = await errorResponse(ERROR_MESSAGES.AUTH_EXPIRED, 401).json()
  assert.equal(unauthorized.category, 'AUTH_EXPIRED')
  assert.equal(unauthorized.requiresReauth, true)

  const forbidden = await errorResponse('Bạn không có quyền thực hiện thao tác này.', 403).json()
  assert.equal(forbidden.category, 'FORBIDDEN')
  assert.equal(forbidden.error, 'Bạn không có quyền thực hiện thao tác này.')

  const notFound = await errorResponse('Không tìm thấy dự án bạn yêu cầu.', 404).json()
  assert.equal(notFound.category, 'NOT_FOUND')
  assert.equal(notFound.error, 'Không tìm thấy dự án bạn yêu cầu.')
})

test('413/415/422 responses keep actionable Vietnamese copy', async () => {
  const tooLarge = await errorResponse(
    'Ảnh phải có dung lượng lớn hơn 0 và không quá 5 MB.',
    413
  ).json()
  assert.equal(tooLarge.category, 'VALIDATION_ERROR')
  assert.equal(tooLarge.error, 'Ảnh phải có dung lượng lớn hơn 0 và không quá 5 MB.')

  const unsupported = await errorResponse(
    'Chỉ hỗ trợ ảnh JPEG, PNG, GIF, WebP hoặc AVIF.',
    415
  ).json()
  assert.equal(unsupported.category, 'VALIDATION_ERROR')
  assert.match(unsupported.error, /JPEG/)

  const unprocessable = await errorResponse('Tệp bạn chọn chưa hợp lệ.', 422).json()
  assert.equal(unprocessable.category, 'VALIDATION_ERROR')
})

test('raw English 4xx messages are replaced by Vietnamese catalog copy', async () => {
  const res = await errorResponse('Unauthorized', 401).json()
  assert.equal(res.error, ERROR_MESSAGES.AUTH_EXPIRED)

  const notFound = await errorResponse('Blog not found', 404).json()
  assert.equal(notFound.error, ERROR_MESSAGES.NOT_FOUND)
})
