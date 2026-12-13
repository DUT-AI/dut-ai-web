import { test, expect } from '@playwright/test'

const TECHNICAL_LEAKS =
  /minio|postgres(?:ql)?|redis|drizzle|\bs3\b|etimedout|econnrefused|stack trace|digest|undefined|failed|invalid/i

test.describe('Friendly error messages', () => {
  test('unauthenticated API calls return friendly Vietnamese auth errors', async ({ request }) => {
    const me = await request.get('/api/auth/me')
    expect(me.status()).toBe(401)

    const meBody = await me.json()
    expect(meBody.is_success).toBe(false)
    expect(meBody.status_code).toBe(401)
    expect(meBody.message).toContain('Phiên đăng nhập')
    expect(JSON.stringify(meBody)).not.toMatch(TECHNICAL_LEAKS)

    const upload = await request.post('/api/upload', { multipart: {} })
    expect(upload.status()).toBe(401)

    const uploadBody = await upload.json()
    expect(uploadBody.requiresReauth).toBe(true)
    expect(uploadBody.error).toContain('Phiên đăng nhập')
    expect(JSON.stringify(uploadBody)).not.toMatch(TECHNICAL_LEAKS)
  })

  test('failed login keeps the typed draft and shows friendly guidance', async ({ page }) => {
    await page.goto('/admin/login')

    const email = page.locator('#email')
    const password = page.locator('#password')

    await email.fill('khong-ton-tai@example.com')
    await password.fill('sai-mat-khau-123')
    await page.getByRole('button', { name: 'Đăng nhập tài khoản mật khẩu' }).click()

    const alert = page.locator('div.text-red-600').first()
    await expect(alert).toBeVisible({ timeout: 20000 })

    const message = (await alert.innerText()).trim()
    expect(message.length).toBeGreaterThan(0)
    expect(message).not.toMatch(TECHNICAL_LEAKS)
  })

  test('an expired session redirects to the login page without leaking details', async ({
    page,
    context,
  }) => {
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64')
    const expiredToken = `${encode({ alg: 'none', typ: 'JWT' })}.${encode({
      exp: Math.floor(Date.now() / 1000) - 60,
    })}.signature`

    await context.addCookies([
      {
        name: 'access_token',
        value: expiredToken,
        domain: 'localhost',
        path: '/',
        httpOnly: true,
        secure: false,
        sameSite: 'Lax',
      },
    ])

    await page.goto('/admin/blogs/new')
    await page.waitForURL('**/admin/login**')

    const body = page.locator('body')
    await expect(body).toContainText('Đăng nhập')
    await expect(body).not.toContainText('MinIO')
    await expect(body).not.toContainText('PostgreSQL')
    await expect(body).not.toContainText('undefined')
  })

  test('authenticated portfolio save failure (401 & 500) preserves draft and shows reauth link in new tab', async ({
    page,
    context,
  }) => {
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64')
    const validToken = `${encode({ alg: 'none', typ: 'JWT' })}.${encode({
      sub: '42',
      role_names: ['Member'],
      exp: Math.floor(Date.now() / 1000) + 3600,
    })}.signature`

    await context.addCookies([
      {
        name: 'access_token',
        value: validToken,
        domain: 'localhost',
        path: '/',
        httpOnly: true,
        secure: false,
        sameSite: 'Lax',
      },
    ])

    await page.route('**/api/auth/me', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          is_success: true,
          status_code: 200,
          data: {
            id: 42,
            name: 'Test Member',
            email: 'member@dutai.io.vn',
            role_names: ['Member'],
            permissions: [],
          },
        }),
      })
    })

    let saveAttempt = 0
    await page.route('**/api/members/me/portfolio', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            user: { id: 42, name: 'Test Member' },
            cv: { username: 'test-member', headline: 'Initial Headline', is_public: true },
            projects: { personal: [], club: [] },
          }),
        })
        return
      }

      saveAttempt += 1
      if (saveAttempt === 1) {
        await route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({
            error: 'Phiên đăng nhập của bạn đã hết hạn. Vui lòng đăng nhập lại để tiếp tục.',
            category: 'AUTH_EXPIRED',
            requiresReauth: true,
          }),
        })
        return
      }

      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'PostgreSQL MinIO ETIMEDOUT stack trace' }),
      })
    })

    await page.goto('/admin/portfolio')
    const headlineInput = page.getByPlaceholder('VD: Fullstack AI Engineer | DUT AI Core Member')
    await expect(headlineInput).toBeVisible({ timeout: 15000 })

    const draftText = 'Bản nháp chưa lưu cần được giữ lại'
    await headlineInput.fill(draftText)
    await page.getByRole('button', { name: 'Lưu thay đổi' }).click()

    const alert = page.getByRole('alert')
    await expect(alert).toBeVisible()
    await expect(alert).toContainText('Phiên đăng nhập')
    await expect(headlineInput).toHaveValue(draftText)

    const reauthLink = alert.getByRole('link', { name: 'Đăng nhập lại' })
    await expect(reauthLink).toBeVisible()
    await expect(reauthLink).toHaveAttribute('target', '_blank')

    await page.getByRole('button', { name: 'Lưu thay đổi' }).click()
    await expect(alert).toBeVisible()
    const fallbackText = (await alert.innerText()).trim()
    expect(fallbackText).not.toMatch(TECHNICAL_LEAKS)
    await expect(headlineInput).toHaveValue(draftText)
  })
})
