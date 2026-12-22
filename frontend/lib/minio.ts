import { randomUUID } from 'node:crypto'
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { isValidStorageKey, storageObjectUrl, toStorageKey } from './storage-keys'

const EVENT_IMAGE_FOLDERS = new Set(['events', 'moments'])

function getBucketName() {
  return process.env.MINIO_BUCKET_NAME || 'web-clb-dev'
}

function getPublicBaseUrl() {
  const endpoint = process.env.MINIO_ENDPOINT || 'https://s3.dutai.io.vn'
  const secure = process.env.MINIO_SECURE?.toLowerCase() !== 'false'
  const protocol = secure ? 'https' : 'http'
  const fallback = endpoint.startsWith('http') ? endpoint : `${protocol}://${endpoint}`
  return (process.env.MINIO_PUBLIC_URL || fallback).replace(/\/$/, '')
}

let cachedS3Client: { key: string; client: S3Client } | null = null

function getS3Client() {
  const endpoint = process.env.MINIO_ENDPOINT || 'https://s3.dutai.io.vn'
  const accessKeyId = process.env.MINIO_ACCESS_KEY || ''
  const secretAccessKey = process.env.MINIO_SECRET_KEY || ''
  const secure = process.env.MINIO_SECURE?.toLowerCase() !== 'false'
  const region = process.env.MINIO_REGION || 'us-east-1'
  if (!accessKeyId || !secretAccessKey) throw new Error('Storage credentials are required')

  const protocol = secure ? 'https' : 'http'
  const fullEndpoint = endpoint.startsWith('http') ? endpoint : `${protocol}://${endpoint}`
  const cacheKey = `${fullEndpoint}|${region}|${accessKeyId}|${secretAccessKey}`

  if (cachedS3Client && cachedS3Client.key === cacheKey) {
    return cachedS3Client.client
  }

  const client = new S3Client({
    endpoint: fullEndpoint,
    region,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
    forcePathStyle: true,
    maxAttempts: 3,
    customUserAgent: 'DUT-AI-Web/1.0',
  })

  cachedS3Client = { key: cacheKey, client }
  return client
}

function isRetryableUploadError(err: unknown): boolean {
  const status = (err as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode
  if (status && (status === 408 || status === 429 || status >= 500)) {
    return true
  }
  const message = err instanceof Error ? err.message : String(err)
  return /timeout|econnreset|etimedout|epipe|socket|xml parse error/i.test(message)
}

async function sendWithRetry(s3: S3Client, command: PutObjectCommand, maxAttempts = 3) {
  let lastError: unknown
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await s3.send(command)
    } catch (err) {
      lastError = err
      if (attempt === maxAttempts || !isRetryableUploadError(err)) {
        throw err
      }
      await new Promise((resolve) => setTimeout(resolve, 500 * attempt))
    }
  }
  throw lastError
}

export async function uploadToMinIO(
  fileBuffer: Buffer,
  fileName: string,
  contentType: string,
  folder = 'uploads',
  ownerId?: string
): Promise<{ url: string; key: string }> {
  const bucketName = getBucketName()
  const s3 = getS3Client()

  const safeFolder = /^[a-z0-9][a-z0-9/_-]*$/i.test(folder) ? folder : 'uploads'
  const cleanName = fileName.replace(/[^a-zA-Z0-9.-]/g, '_') || 'image'
  const key = toStorageKey(`${safeFolder}/${randomUUID()}-${cleanName}`, contentType)

  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: key,
    Body: fileBuffer,
    ContentType: contentType,
    Metadata: ownerId ? { 'owner-id': ownerId } : undefined,
  })

  await sendWithRetry(s3, command)

  return {
    url: storageObjectUrl(key),
    key,
  }
}

function getManagedEventImageKey(url: string): string | null {
  try {
    const proxyBase = new URL(storageObjectUrl(''), 'http://storage.local')
    const proxyUrl = new URL(url, 'http://storage.local')
    if (proxyUrl.origin === proxyBase.origin && proxyUrl.pathname.startsWith(proxyBase.pathname)) {
      const key = proxyUrl.pathname
        .slice(proxyBase.pathname.length)
        .split('/')
        .map(decodeURIComponent)
        .join('/')
      const [tier, folder] = key.split('/')
      return isValidStorageKey(key) &&
        ['ssd', 'hdd'].includes(tier) &&
        EVENT_IMAGE_FOLDERS.has(folder)
        ? key
        : null
    }
    const publicBase = new URL(`${getPublicBaseUrl()}/`)
    const objectUrl = new URL(url)
    if (objectUrl.origin !== publicBase.origin) return null

    const basePath = publicBase.pathname.replace(/\/$/, '')
    const bucketPrefix = `${basePath}/${encodeURIComponent(getBucketName())}/`
    if (!objectUrl.pathname.startsWith(bucketPrefix)) return null

    const encodedKey = objectUrl.pathname.slice(bucketPrefix.length)
    const key = encodedKey.split('/').map(decodeURIComponent).join('/')
    const parts = key.split('/')
    const folder = ['ssd', 'hdd'].includes(parts[0]) ? parts[1] : parts[0]
    return isValidStorageKey(key) && EVENT_IMAGE_FOLDERS.has(folder) ? key : null
  } catch {
    return null
  }
}

export async function getFileFromMinIO(key: string, range?: string) {
  if (!isValidStorageKey(key) || !/^(ssd|hdd)\//.test(key)) throw new Error('Invalid object key')
  return getS3Client().send(
    new GetObjectCommand({
      Bucket: getBucketName(),
      Key: key,
      Range: range,
    })
  )
}

export async function deleteFileFromMinIO(key: string): Promise<boolean> {
  try {
    const s3 = getS3Client()
    await s3.send(
      new DeleteObjectCommand({
        Bucket: getBucketName(),
        Key: key,
      })
    )
    return true
  } catch (err) {
    console.error('Failed to delete object from MinIO:', err)
    return false
  }
}

export async function deleteEventImageFromMinIO(url: string): Promise<boolean> {
  const key = getManagedEventImageKey(url)
  if (!key) return false

  await getS3Client().send(
    new DeleteObjectCommand({
      Bucket: getBucketName(),
      Key: key,
    })
  )
  return true
}
