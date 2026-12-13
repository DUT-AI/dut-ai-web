import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createDiagnosticErrorRecord,
  redactSensitive,
  toUserFacingNotice,
} from '../../lib/errors/sanitizer'

test('redactSensitive masks credentials, tokens and cookies', () => {
  const raw =
    'password=hunter2 token: abc123 authorization: Bearer eyJhbGciOi.xyz ' +
    'cookie: access_token=leak; refresh_token=leak2 apiKey=key-999 secret=shhh'

  const redacted = redactSensitive(raw)

  for (const secret of [
    'hunter2',
    'abc123',
    'eyJhbGciOi.xyz',
    'leak',
    'leak2',
    'key-999',
    'shhh',
  ]) {
    assert.equal(redacted.includes(secret), false, `expected ${secret} to be redacted`)
  }
  assert.ok(redacted.includes('***'))
})

test('diagnostic records contain required fields and redacted cause/stack', () => {
  const error = new Error('MinIO upload failed password=hunter2')
  const record = createDiagnosticErrorRecord({
    layer: 'nextjs-api',
    actionOrRoute: '/api/upload',
    category: 'INTERNAL_ERROR',
    error,
    upstreamTarget: 'minio.internal',
  })

  assert.ok(record.timestamp)
  assert.equal(record.layer, 'nextjs-api')
  assert.equal(record.actionOrRoute, '/api/upload')
  assert.equal(record.category, 'INTERNAL_ERROR')
  assert.equal(record.causeName, 'Error')
  assert.equal(record.causeMessage.includes('hunter2'), false)
  if (record.stack) {
    assert.equal(record.stack.includes('hunter2'), false)
  }
})

test('diagnostic stack traces are redacted', () => {
  const error = new Error('db failed token=super-secret')
  const record = createDiagnosticErrorRecord({
    layer: 'nextjs-ssr',
    actionOrRoute: '/admin/blogs',
    category: 'INTERNAL_ERROR',
    error,
  })

  assert.equal(record.stack?.includes('super-secret'), false)
})

test('user-facing notices never contain error codes or digests', () => {
  const notice = toUserFacingNotice(new Error('ERR_UPLOAD_500 digest=abc123'))

  assert.doesNotMatch(notice.message, /ERR_UPLOAD_500|digest|abc123/)
  assert.doesNotMatch(notice.message, /\b\d{3,}\b/)
})
