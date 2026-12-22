import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import { S3Client } from '@aws-sdk/client-s3'
import { db } from '../../lib/db'
import { GET, HEAD } from '../../app/api/storage/[...key]/route'
import { withMockCookies } from './helpers/mock-request'

process.env.MINIO_ACCESS_KEY = 'test-access'
process.env.MINIO_SECRET_KEY = 'test-secret'

const objectBody = (value: string) => ({ transformToWebStream: () => new Blob([value]).stream() })
const access = (isPublic = false, isOwner = false) => ({
  is_public: isPublic,
  is_owner: isOwner,
  is_site_public: isPublic,
  public_owner_ids: [] as number[],
  has_private_reference: false,
})

const context = (key = 'ssd/events/photo.png') => ({
  params: Promise.resolve({ key: key.split('/') }),
})

test('anonymous readers can stream images referenced by public web content', async () => {
  const query = mock.method(db, 'execute', async () => [access(true)])
  const send = mock.method(S3Client.prototype, 'send', async () => ({
    Body: objectBody('image-bytes'),
    ContentType: 'image/png',
    ContentLength: 11,
  }))
  try {
    const response = await GET(
      new Request('http://localhost/api/storage/ssd/events/photo.png'),
      context()
    )
    assert.equal(response.status, 200)
    assert.equal(await response.text(), 'image-bytes')
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store')
    assert.equal(response.headers.get('Content-Type'), 'image/png')
  } finally {
    query.mock.restore()
    send.mock.restore()
  }
})

test('private or unreferenced objects require authentication before S3 is queried', async () => {
  const query = mock.method(db, 'execute', async () => [access()])
  const send = mock.method(S3Client.prototype, 'send', async () => {
    throw new Error('Must not read S3')
  })
  try {
    const response = await withMockCookies({}, () =>
      GET(
        new Request('http://localhost/api/storage/hdd/resumes/private.pdf'),
        context('hdd/resumes/private.pdf')
      )
    )
    assert.equal(response.status, 401)
    assert.equal(send.mock.callCount(), 0)
  } finally {
    query.mock.restore()
    send.mock.restore()
  }
})

test('single byte ranges and HEAD work without relying on gateway HEAD support', async () => {
  const query = mock.method(db, 'execute', async () => [access(true)])
  const send = mock.method(S3Client.prototype, 'send', async (command: any) => ({
    Body: objectBody('x'),
    ContentType: 'application/pdf',
    ContentLength: command.input.Range ? 1 : 100,
    ContentRange: command.input.Range ? 'bytes 10-10/100' : undefined,
  }))
  try {
    const response = await GET(
      new Request('http://localhost/file', { headers: { Range: 'bytes=10-10' } }),
      context()
    )
    assert.equal(response.status, 206)
    assert.equal(response.headers.get('Content-Range'), 'bytes 10-10/100')
    await response.text()
    const head = await HEAD(new Request('http://localhost/file'), context())
    assert.equal(head.status, 200)
    assert.equal(head.headers.get('Content-Length'), '100')
    assert.equal(await head.text(), '')
  } finally {
    query.mock.restore()
    send.mock.restore()
  }
})

test('invalid keys and multi-range requests are rejected', async () => {
  const query = mock.method(db, 'execute', async () => {
    throw new Error('Must not query DB')
  })
  try {
    assert.equal(
      (await GET(new Request('http://localhost/file'), context('../secret'))).status,
      400
    )
    assert.equal(
      (
        await GET(
          new Request('http://localhost/file', { headers: { Range: 'bytes=0-1,4-5' } }),
          context()
        )
      ).status,
      416
    )
    assert.equal(query.mock.callCount(), 0)
  } finally {
    query.mock.restore()
  }
})

async function withMember<T>(id: number, role: string, callback: () => Promise<T>) {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const token = `${encode({ alg: 'HS256' })}.${encode({ sub: String(id), exp: Math.floor(Date.now() / 1000) + 60 })}.test-fixture`
  const fetch = mock.method(globalThis, 'fetch', async () =>
    Response.json({ data: { id, role_names: [role] } })
  )
  try {
    return await withMockCookies({ access_token: token }, callback)
  } finally {
    fetch.mock.restore()
  }
}

test('private CV metadata only grants access to its owner, including before saving the portfolio', async () => {
  const query = mock.method(db, 'execute', async () => [access()])
  const send = mock.method(S3Client.prototype, 'send', async () => ({
    Body: objectBody('private-cv'),
    ContentType: 'application/pdf',
    Metadata: { 'owner-id': '42' },
  }))
  try {
    for (const [id, role, expected] of [
      [42, 'teammate', 200],
      [43, 'teammate', 403],
      [43, 'Content', 403],
    ] as const) {
      const response = await withMember(id, role, () =>
        GET(new Request('http://localhost/file'), context('hdd/resumes/private.pdf'))
      )
      assert.equal(response.status, expected)
      await response.text()
    }
  } finally {
    query.mock.restore()
    send.mock.restore()
  }
})

test('legacy private CVs without owner metadata remain accessible to their database owner', async () => {
  let queries = 0
  const query = mock.method(db, 'execute', async () => [access(false, ++queries > 1)])
  const send = mock.method(S3Client.prototype, 'send', async () => ({
    Body: objectBody('legacy-cv'),
    ContentType: 'application/pdf',
  }))
  try {
    const response = await withMember(42, 'teammate', () =>
      GET(new Request('http://localhost/file'), context('hdd/resumes/legacy.pdf'))
    )
    assert.equal(response.status, 200)
    assert.equal(await response.text(), 'legacy-cv')
  } finally {
    query.mock.restore()
    send.mock.restore()
  }
})

test('another public portfolio cannot publish a private object owned by someone else', async () => {
  const query = mock.method(db, 'execute', async () => [
    {
      ...access(false, true),
      is_public: true,
      public_owner_ids: [43],
    },
  ])
  const send = mock.method(S3Client.prototype, 'send', async () => ({
    Body: objectBody('private-cv'),
    ContentType: 'application/pdf',
    Metadata: { 'owner-id': '42' },
  }))
  try {
    const response = await withMockCookies({}, () =>
      GET(new Request('http://localhost/file'), context('hdd/resumes/private.pdf'))
    )
    assert.equal(response.status, 401)
    const other = await withMember(43, 'teammate', () =>
      GET(new Request('http://localhost/file'), context('hdd/resumes/private.pdf'))
    )
    assert.equal(other.status, 403)
  } finally {
    query.mock.restore()
    send.mock.restore()
  }
})
