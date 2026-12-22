import test from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import { middleware } from '../../middleware'

test('the shared image optimizer cannot retain private storage objects after visibility changes', () => {
  for (const url of [
    '/api/storage/ssd/uploads/private.png',
    'https://clb.dutai.io.vn/api/storage/ssd/uploads/private.png',
    '/%61pi/storage/ssd/uploads/private.png',
  ]) {
    const request = new NextRequest(
      `http://localhost/_next/image?url=${encodeURIComponent(url)}&w=640&q=75`
    )
    assert.equal(middleware(request).status, 400)
  }
  const normal = new NextRequest('http://localhost/_next/image?url=%2Fimages%2Flogo.png&w=640&q=75')
  assert.equal(middleware(normal).headers.get('x-middleware-next'), '1')
})
