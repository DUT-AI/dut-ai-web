import test from 'node:test'
import assert from 'node:assert/strict'
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3'
import {
  isStorageObjectUrl,
  isValidStorageKey,
  storageObjectUrl,
  toStorageKey,
} from '../../lib/storage-keys'
import { uploadToMinIO, deleteEventImageFromMinIO } from '../../lib/minio'

test('storage routes images to SSD and documents/submissions to HDD', () => {
  assert.equal(toStorageKey('blogs/a.jpg', 'image/jpeg'), 'ssd/blogs/a.jpg')
  assert.equal(toStorageKey('projects/no-extension', 'image/png'), 'ssd/projects/no-extension')
  assert.equal(toStorageKey('resumes/cv.pdf', 'application/pdf'), 'hdd/resumes/cv.pdf')
  assert.equal(toStorageKey('homeworks/a.png', 'image/png'), 'hdd/homeworks/a.png')
  assert.equal(toStorageKey('uploads/archive.zip'), 'hdd/uploads/archive.zip')
  assert.equal(toStorageKey('ssd/events/a.png'), 'ssd/events/a.png')
  for (const key of ['../a', 'events/../a', 'a//b', 'a\\b', 'a/\x00']) {
    assert.equal(isValidStorageKey(key), false)
    assert.throws(() => toStorageKey(key))
  }
})

test('storage URLs encode each segment and remain stable for private objects', () => {
  assert.equal(storageObjectUrl('ssd/blogs/a b#.png'), '/api/storage/ssd/blogs/a%20b%23.png')
  assert.equal(
    storageObjectUrl('ssd/projects/images (3).jpeg'),
    '/api/storage/ssd/projects/images%20%283%29.jpeg'
  )
  assert.equal(isStorageObjectUrl('/api/storage/ssd/events/photo.png'), true)
  assert.equal(isStorageObjectUrl('/api/storage/ssd/%2e%2e/private'), false)
  assert.equal(isStorageObjectUrl('//other.example/api/storage/ssd/events/photo.png'), false)
})

test('uploads and managed event deletion use the new bucket and tiered keys', async () => {
  process.env.MINIO_ACCESS_KEY = 'test-access'
  process.env.MINIO_SECRET_KEY = 'test-secret'
  process.env.MINIO_BUCKET_NAME = 'web-clb-dev'
  const originalSend = S3Client.prototype.send
  const commands: any[] = []
  S3Client.prototype.send = (async (command: any) => {
    commands.push(command)
    return {}
  }) as typeof originalSend
  try {
    const image = await uploadToMinIO(
      Buffer.from('image'),
      'photo.png',
      'image/png',
      'events',
      '42'
    )
    assert.match(image.key, /^ssd\/events\/.+photo\.png$/)
    assert.equal(image.url, `/api/storage/${image.key}`)
    assert.ok(commands[0] instanceof PutObjectCommand)
    assert.equal(commands[0].input.Bucket, 'web-clb-dev')
    assert.equal(commands[0].input.Metadata?.['owner-id'], '42')
    const cv = await uploadToMinIO(Buffer.from('pdf'), 'cv.pdf', 'application/pdf', 'resumes')
    assert.match(cv.key, /^hdd\/resumes\//)
    assert.equal(await deleteEventImageFromMinIO(image.url), true)
    assert.ok(commands[2] instanceof DeleteObjectCommand)
    assert.equal(commands[2].input.Key, image.key)
    assert.equal(
      await deleteEventImageFromMinIO('https://unrelated.example/api/storage/' + image.key),
      false
    )
    assert.equal(await deleteEventImageFromMinIO(cv.url), false)
  } finally {
    S3Client.prototype.send = originalSend
  }
})
