// Runs the production Docker frontend with an isolated fixture IdP and real S3.
// No production identity provider or real user account is modified.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { spawn, execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { writeFile, mkdir } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { resolve } from 'node:path'
import { config } from 'dotenv'
import postgres from 'postgres'
import { chromium } from '@playwright/test'
import { DeleteObjectCommand, GetObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { deleteEventImageFromMinIO } from '../lib/minio.ts'
import { buildProjectPath } from '../app/projects/project-route.ts'

config({ path: resolve('../.env'), quiet: true })
const root = resolve('..')
const output = resolve('../output/s3-migration')
await mkdir(output, { recursive: true })
const marker = `s3-smoke-${randomUUID()}`
const rowTitle = `[E2E-TEST] ${marker}`
const containerName = `dut-ai-web-${marker}`
const base = 'http://localhost:3002'
const userId = 1999999001
const sql = postgres({
  host: process.env.POSTGRES_HOST,
  port: Number(process.env.POSTGRES_PORT || 5432),
  username: process.env.POSTGRES_USER,
  password: process.env.POSTGRES_PASSWORD,
  database: process.env.POSTGRES_DB,
  max: 2,
})
const client = new S3Client({
  endpoint: process.env.MINIO_ENDPOINT,
  region: process.env.MINIO_REGION,
  credentials: {
    accessKeyId: process.env.MINIO_ACCESS_KEY,
    secretAccessKey: process.env.MINIO_SECRET_KEY,
  },
  forcePathStyle: true,
  customUserAgent: 'DUT-AI-Web-Smoke/1.0',
})
const keys = new Set()
const checks = []
const tokens = new Map()
const makeToken = (id, role) => {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const token = `${encode({ alg: 'HS256' })}.${encode({ sub: String(id), exp: Math.floor(Date.now() / 1000) + 600 })}.${randomUUID()}`
  tokens.set(token, { id, name: 'Storage smoke fixture', role_names: [role] })
  return token
}
const idp = createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json')
  if (req.url === '/api/v1/auth/me') {
    const token = req.headers.authorization?.replace(/^Bearer /, '')
    const profile = tokens.get(token)
    res.statusCode = profile ? 200 : 401
    return res.end(JSON.stringify(profile ? { data: profile } : { error: 'unauthorized' }))
  }
  res.end(JSON.stringify({ data: [] }))
})
await new Promise((done) => idp.listen(0, '0.0.0.0', done))
const idpPort = idp.address().port
let browser
let service
let logs = ''
let createdPortfolio = false
let passed = false
const rememberUrl = (url) => {
  assert.ok(url.startsWith('/api/storage/'))
  const key = url.slice('/api/storage/'.length).split('/').map(decodeURIComponent).join('/')
  assert.ok(key.includes(marker), "Cleanup must only target this run's objects")
  keys.add(key)
  return key
}
const record = (message) => {
  checks.push(message)
  console.log('[PASS]', message)
}

try {
  assert.equal(
    (await sql`SELECT 1 FROM user_cv WHERE user_id IN (${userId}, ${userId + 1})`).length,
    0,
    'Fixture user must be unused'
  )
  service = spawn(
    'docker',
    [
      'compose',
      'run',
      '--rm',
      '--no-deps',
      '--name',
      containerName,
      '-p',
      '127.0.0.1:3002:3000',
      '-e',
      `DUTAI_MANAGE_API_URL=http://host.docker.internal:${idpPort}`,
      '-e',
      `DUT_MANAGER_USERS_URL=http://host.docker.internal:${idpPort}/users`,
      'frontend',
    ],
    { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }
  )
  service.stdout.on('data', (data) => {
    logs += data
    logs = logs.slice(-12000)
  })
  service.stderr.on('data', (data) => {
    logs += data
    logs = logs.slice(-12000)
  })
  let ready = false
  for (let i = 0; i < 120; i++) {
    try {
      if (
        (await fetch(`${base}/api/auth/me`, { signal: AbortSignal.timeout(1500) })).status === 401
      ) {
        ready = true
        break
      }
    } catch {
      /* container is still starting */
    }
    await delay(1000)
  }
  assert.ok(ready, `Smoke frontend did not start: ${logs}`)
  browser = await chromium.launch({ headless: true, channel: 'chromium' })
  const owner = await browser.newContext()
  await owner.addCookies([
    { name: 'access_token', value: makeToken(userId, 'teammate'), url: base },
  ])
  const page = await owner.newPage()
  await page.goto(`${base}/api/auth/me`)
  const profile = await page.textContent('body')
  assert.ok(profile.includes(String(userId)))

  const image = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=',
    'base64'
  )
  const imageResult = await page.evaluate(
    async ({ bytes, name }) => {
      const data = new FormData()
      data.set('file', new File([new Uint8Array(bytes)], name, { type: 'image/png' }))
      data.set('folder', 'events')
      const response = await fetch('/api/upload', { method: 'POST', body: data })
      return { status: response.status, body: await response.json() }
    },
    { bytes: [...image], name: `${marker}.png` }
  )
  assert.equal(imageResult.status, 200, JSON.stringify(imageResult.body))
  const imageUrl = imageResult.body.url
  const imageKey = rememberUrl(imageUrl)
  assert.ok(imageKey.startsWith('ssd/events/'))
  const storedImage = await client.send(
    new GetObjectCommand({ Bucket: process.env.MINIO_BUCKET_NAME, Key: imageKey })
  )
  assert.deepEqual(Buffer.from(await storedImage.Body.transformToByteArray()), image)
  assert.equal(storedImage.Metadata['owner-id'], String(userId))
  assert.equal((await owner.request.get(`${base}${imageUrl}`)).status(), 200)
  assert.equal((await fetch(`${base}${imageUrl}`)).status, 401)
  record('Browser image upload writes exact bytes to web-clb-dev/ssd/ with owner metadata')

  await sql`INSERT INTO public_events (title, img_url) VALUES (${rowTitle}, ${imageUrl})`
  assert.equal((await fetch(`${base}${imageUrl}`)).status, 200)
  const rendered = await page.evaluate(
    (src) =>
      new Promise((done) => {
        const img = new Image()
        img.onload = () => done(img.naturalWidth > 0)
        img.onerror = () => done(false)
        img.src = src
        document.body.append(img)
      }),
    imageUrl
  )
  assert.equal(rendered, true)
  record('Public content images stream from the private bucket and render in Chromium')

  await page.setContent(
    '<!doctype html><html><body><h1>Storage PDF smoke test</h1><p>Private CV iframe verification fixture.</p></body></html>'
  )
  const pdf = await page.pdf({ format: 'A4' })
  const cvResult = await page.evaluate(
    async ({ bytes, name }) => {
      const data = new FormData()
      data.set('file', new File([new Uint8Array(bytes)], name, { type: 'application/pdf' }))
      const response = await fetch('/api/members/me/cv', { method: 'POST', body: data })
      return { status: response.status, body: await response.json() }
    },
    { bytes: [...pdf], name: `[E2E-TEST] ${marker}.pdf` }
  )
  assert.equal(cvResult.status, 200, JSON.stringify(cvResult.body))
  createdPortfolio = true
  const cvUrl = cvResult.body.data.file_url
  const pdfErrors = []
  const onPdfConsole = (message) => {
    if (message.type() === 'error' && message.text().includes(cvUrl)) {
      pdfErrors.push(message.text())
    }
  }
  page.on('console', onPdfConsole)
  const cvKey = rememberUrl(cvUrl)
  assert.ok(cvKey.startsWith('hdd/resumes/'))
  await sql`UPDATE user_cv SET is_public = false, headline = ${rowTitle} WHERE user_id = ${userId}`
  const download = await owner.request.get(`${base}${cvUrl}`)
  assert.equal(download.status(), 200)
  assert.deepEqual(await download.body(), pdf)
  assert.equal(download.headers()['x-frame-options'], 'SAMEORIGIN')
  assert.equal(
    download.headers()['content-security-policy'],
    "default-src 'none'; frame-ancestors 'self'"
  )
  const frameResponse = page.waitForResponse(
    (response) =>
      response.url() === `${base}${cvUrl}` && response.request().resourceType() === 'document'
  )
  await page.evaluate((src) => {
    const frame = document.createElement('iframe')
    frame.src = src
    frame.width = '900'
    frame.height = '700'
    document.body.append(frame)
  }, cvUrl)
  assert.equal((await frameResponse).status(), 200)
  assert.equal(
    (await fetch(`${base}/_next/image?url=${encodeURIComponent(cvUrl)}&w=640&q=75`)).status,
    400
  )
  const range = await owner.request.get(`${base}${cvUrl}`, { headers: { Range: 'bytes=0-7' } })
  assert.equal(range.status(), 206)
  assert.deepEqual(await range.body(), pdf.subarray(0, 8))
  const head = await owner.request.head(`${base}${cvUrl}`)
  assert.equal(head.status(), 200)
  assert.equal(Number(head.headers()['content-length']), pdf.length)
  await page.screenshot({ path: resolve(output, 'cv-iframe-after-migration.png'), fullPage: true })
  page.off('console', onPdfConsole)
  assert.deepEqual(pdfErrors, [], 'The browser must not block the CV viewer with CSP/frame policy')
  record('Private CV iframe loads without CSP or frame-policy errors')
  record('Browser CV upload writes to HDD; download, Range and HEAD preserve bytes')

  assert.equal((await fetch(`${base}${cvUrl}`)).status, 401)
  for (const role of ['teammate', 'Content']) {
    const other = await browser.newContext()
    await other.addCookies([
      { name: 'access_token', value: makeToken(userId + 1, role), url: base },
    ])
    assert.equal((await other.request.get(`${base}${cvUrl}`)).status(), 403)
    await other.close()
  }
  await sql`INSERT INTO user_cv (user_id, cv_file_url, is_public, headline) VALUES (${userId + 1}, ${cvUrl}, true, ${rowTitle})`
  assert.equal((await fetch(`${base}${cvUrl}`)).status, 401)
  await sql`DELETE FROM user_cv WHERE user_id = ${userId + 1} AND cv_file_url = ${cvUrl}`
  await sql`UPDATE user_cv SET is_public = true WHERE user_id = ${userId}`
  assert.equal((await fetch(`${base}${cvUrl}`)).status, 200)
  await sql`UPDATE user_cv SET is_public = false, headline = ${rowTitle} WHERE user_id = ${userId}`
  assert.equal((await fetch(`${base}${cvUrl}`)).status, 401)
  record(
    'Private CV rejects guests and other members/Content; portfolio visibility takes effect immediately'
  )

  const backendForm = new FormData()
  backendForm.set('file', new File([image], `${marker}-backend.png`, { type: 'image/png' }))
  const backendUpload = await fetch('http://localhost:8002/api/v1/media/upload?folder=events', {
    method: 'POST',
    body: backendForm,
  })
  const backendBody = await backendUpload.json()
  assert.equal(backendUpload.status, 200, JSON.stringify(backendBody))
  const backendKey = rememberUrl(backendBody.url)
  assert.ok(backendKey.startsWith('ssd/events/'))
  const backendObject = await client.send(
    new GetObjectCommand({ Bucket: process.env.MINIO_BUCKET_NAME, Key: backendKey })
  )
  assert.deepEqual(Buffer.from(await backendObject.Body.transformToByteArray()), image)
  record('FastAPI Docker upload uses the same new bucket and SSD naming')

  const legacy =
    await sql`SELECT id, title, image_url FROM projects WHERE image_url LIKE '/api/storage/%' ORDER BY id`
  assert.ok(legacy.length > 0, 'At least one migrated project image must be checked')
  for (const row of legacy) {
    assert.equal((await fetch(`${base}${row.image_url}`)).status, 200)
  }
  await page.goto(`${base}${buildProjectPath(legacy[0])}`, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(
    () => {
      const images = [...document.images].filter((image) => image.src.includes('/api/storage/'))
      return images.length > 0 && images.every((image) => image.complete && image.naturalWidth > 0)
    },
    null,
    { timeout: 20000 }
  )
  await page.screenshot({ path: resolve(output, 'projects-after-migration.png'), fullPage: true })
  record('Existing migrated project image URLs remain readable in the production app')

  await sql`DELETE FROM public_events WHERE title = ${rowTitle}`
  assert.equal(await deleteEventImageFromMinIO(imageUrl), true)
  keys.delete(imageKey)
  await assert.rejects(
    () =>
      client.send(new GetObjectCommand({ Bucket: process.env.MINIO_BUCKET_NAME, Key: imageKey })),
    (error) => error.name === 'NoSuchKey'
  )
  record('Managed event image deletion removes the tiered S3 object')
  passed = true
} finally {
  await browser?.close()
  for (const key of keys) {
    await client.send(new DeleteObjectCommand({ Bucket: process.env.MINIO_BUCKET_NAME, Key: key }))
  }
  await sql`DELETE FROM public_events WHERE title = ${rowTitle}`
  if (createdPortfolio)
    await sql`DELETE FROM user_cv WHERE user_id IN (${userId}, ${userId + 1}) AND cv_file_url LIKE ${`%${marker}%`}`
  await sql.end()
  try {
    execFileSync('docker', ['rm', '-f', containerName], { windowsHide: true, stdio: 'ignore' })
  } catch {
    /* already removed */
  }
  idp.closeAllConnections()
  await new Promise((done) => idp.close(done))
  await writeFile(resolve(output, 'docker-smoke.log'), logs)
  await writeFile(
    resolve(output, 'browser-smoke.json'),
    JSON.stringify({ passed, checks, fixture_cleanup: true }, null, 2)
  )
}
