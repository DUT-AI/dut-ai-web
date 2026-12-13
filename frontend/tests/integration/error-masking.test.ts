import test from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import { GET } from '../../app/api/auth/me/route'
import { POST as NEWSLETTER_POST } from '../../app/api/newsletter/route'
import { createMockRequest, withMockCookies } from './helpers/mock-request'
import { fetchCurrentSsoUser } from '../../lib/auth-sso'
import { ERROR_COPY, ERROR_MESSAGES } from '../../lib/errors/catalog'
import { SafeUserError, handleServerError } from '../../lib/errors/sanitizer'
import { noticeResponse } from '../../lib/cors'

const originalFetch = globalThis.fetch

function restoreFetch() {
  globalThis.fetch = originalFetch
}

function createFakeJwt(payload: Record<string, unknown>): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64')
  const now = Math.floor(Date.now() / 1000)
  return `${encode({ alg: 'none', typ: 'JWT' })}.${encode({
    sub: '42',
    exp: now + 3600,
    ...payload,
  })}.signature`
}

function stubFetch(handler: (url: RequestInfo | URL) => Promise<Response> | Response) {
  globalThis.fetch = (async (input: RequestInfo | URL) => handler(input)) as typeof globalThis.fetch
}

test('fetchCurrentSsoUser turns an IdP timeout into a safe SERVICE_UNAVAILABLE error', async () => {
  stubFetch(async () => {
    const error = new Error('The operation was aborted due to timeout')
    error.name = 'TimeoutError'
    throw error
  })

  try {
    await assert.rejects(
      () => fetchCurrentSsoUser(createFakeJwt({ sub: 'timeout-case' })),
      (error: unknown) => {
        assert.ok(error instanceof SafeUserError)
        assert.equal(error.category, 'SERVICE_UNAVAILABLE')
        assert.equal(error.message, ERROR_COPY.authUnavailable)
        return true
      }
    )
  } finally {
    restoreFetch()
  }
})

test('fetchCurrentSsoUser treats rejected tokens as an unauthenticated state', async () => {
  stubFetch(async () => new Response('Unauthorized', { status: 401 }))

  try {
    const user = await fetchCurrentSsoUser(createFakeJwt({ sub: 'rejected-case' }))
    assert.equal(user, null)
  } finally {
    restoreFetch()
  }
})

test('GET /api/auth/me returns a sanitized 503 when the IdP is unreachable', async () => {
  stubFetch(async () => {
    const error = new Error('getaddrinfo ENOTFOUND manage.internal')
    ;(error as { code?: string }).code = 'ENOTFOUND'
    throw error
  })

  const token = createFakeJwt({ sub: 'me-503-case' })
  const req = createMockRequest('http://localhost:3000/api/auth/me', {
    cookies: { access_token: token },
  })

  try {
    const res = await withMockCookies({ access_token: token }, () => GET(req))
    assert.equal(res.status, 503)

    const raw = await res.text()
    const body = JSON.parse(raw)

    assert.equal(body.is_success, false)
    assert.equal(body.status_code, 503)
    assert.equal(body.category, 'SERVICE_UNAVAILABLE')
    assert.equal(body.message, ERROR_COPY.authUnavailable)
    assert.doesNotMatch(raw, /minio|postgres|redis|drizzle|s3\b|enotfound|stack|digest/i)
  } finally {
    restoreFetch()
  }
})

test('storage failures are masked before they reach the upload response', async () => {
  const storageError = new Error(
    'MinIO upload failed: ETIMEDOUT while calling put-object on minio.dutai.site'
  )

  const notice = handleServerError({
    error: storageError,
    layer: 'nextjs-api',
    actionOrRoute: 'POST /api/upload',
    fallbackCategory: 'SERVICE_UNAVAILABLE',
    safeMessage: ERROR_COPY.uploadUnavailable,
  })

  assert.equal(notice.category, 'SERVICE_UNAVAILABLE')
  assert.equal(notice.message, ERROR_COPY.uploadUnavailable)

  const response = noticeResponse(notice, 503)
  const raw = await response.text()

  assert.equal(response.status, 503)
  assert.doesNotMatch(raw, /minio|etimedout|put-object|stack|digest/i)
  assert.match(raw, /Không thể tải tệp lên/)
})

test('unexpected 500s always expose the canonical Vietnamese fallback', async () => {
  const notice = handleServerError({
    error: new Error('DrizzleQueryError: relation "blogs" does not exist'),
    layer: 'nextjs-api',
    actionOrRoute: 'GET /api/blogs',
    fallbackCategory: 'INTERNAL_ERROR',
  })

  assert.equal(notice.category, 'INTERNAL_ERROR')
  assert.equal(notice.message, ERROR_MESSAGES.INTERNAL_ERROR)
})

test('POST /api/newsletter sanitizes missing email and upstream failures', async () => {
  const missingReq = new NextRequest('http://localhost:3000/api/newsletter', {
    method: 'POST',
    body: JSON.stringify({}),
  })
  const missingRes = await NEWSLETTER_POST(missingReq, { params: Promise.resolve({}) })
  assert.equal(missingRes.status, 400)
  const missingBody = await missingRes.json()
  assert.equal(missingBody.category, 'VALIDATION_ERROR')
  assert.doesNotMatch(missingBody.error, /required|invalid|error/i)

  stubFetch(async () => {
    throw new Error('connect ETIMEDOUT buttondown.email')
  })
  try {
    const failReq = new NextRequest('http://localhost:3000/api/newsletter', {
      method: 'POST',
      body: JSON.stringify({ email: 'test@example.com' }),
    })
    const failRes = await NEWSLETTER_POST(failReq, { params: Promise.resolve({}) })
    assert.ok(failRes.status >= 500)
    const raw = await failRes.text()
    assert.doesNotMatch(raw, /etimedout|buttondown|stack|digest/i)
  } finally {
    restoreFetch()
  }
})
