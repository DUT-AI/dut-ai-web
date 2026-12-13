'use server'

import { redirect } from 'next/navigation'
import { createAdminSession, clearAdminSession, fetchCurrentUser } from '@/lib/admin-auth'
import { DUTAI_MANAGE_API_URL, DutAiUserProfile } from '@/lib/auth-sso'
import { hasContentAccess } from '@/lib/enums/roles'
import { ERROR_COPY } from '@/lib/errors/catalog'
import { actionFailureFromError, SafeUserError, isUserSafeMessage } from '@/lib/errors/sanitizer'

const AUTH_LOGIN_URL = `${DUTAI_MANAGE_API_URL}/api/v1/auth/login`

export async function loginAdminAction(prevState: any, formData: FormData) {
  const email =
    (formData.get('email') as string)?.trim() || (formData.get('username') as string)?.trim()
  const password = (formData.get('password') as string)?.trim()
  const redirectTarget = (formData.get('redirect') as string)?.trim()

  if (!email || !password) {
    return {
      error: 'Vui lòng nhập đầy đủ Email và Mật khẩu',
      category: 'VALIDATION_ERROR',
    }
  }

  let adminUser: DutAiUserProfile | null = null

  try {
    const res = await fetch(AUTH_LOGIN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email,
        password,
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    })

    const resData = await res.json().catch(() => null)

    if (!res.ok || !resData || !resData.is_success) {
      if (res.status >= 500) {
        return actionFailureFromError(
          new SafeUserError({
            category: 'SERVICE_UNAVAILABLE',
            message: ERROR_COPY.authUnavailable,
            originalError: { status: res.status, name: 'SsoLoginError' },
          }),
          {
            layer: 'nextjs-action',
            actionOrRoute: 'loginAdminAction',
            fallbackCategory: 'SERVICE_UNAVAILABLE',
          }
        )
      }

      const upstreamMessage = resData?.message || resData?.detail
      return {
        error: isUserSafeMessage(upstreamMessage) ? upstreamMessage : 'Sai tài khoản hoặc mật khẩu',
        category: 'VALIDATION_ERROR' as const,
      }
    }

    const tokenData = resData.data
    const accessToken = tokenData?.access_token
    const refreshToken = tokenData?.refresh_token

    if (!accessToken) {
      return {
        error: 'Không nhận được thông tin xác thực từ máy chủ. Vui lòng đăng nhập lại.',
        category: 'AUTH_EXPIRED' as const,
        requiresReauth: true,
      }
    }

    adminUser = await fetchCurrentUser(accessToken)

    if (!adminUser) {
      return {
        error: 'Không thể xác thực thông tin tài khoản lúc này. Vui lòng thử lại sau.',
        category: 'AUTH_EXPIRED' as const,
        requiresReauth: true,
      }
    }

    await createAdminSession({
      accessToken,
      refreshToken,
      user: adminUser,
    })
  } catch (err) {
    return actionFailureFromError(err, {
      layer: 'nextjs-action',
      actionOrRoute: 'loginAdminAction',
      fallbackCategory: 'SERVICE_UNAVAILABLE',
      safeMessage: ERROR_COPY.authUnavailable,
    })
  }

  let destination = redirectTarget && redirectTarget.startsWith('/') ? redirectTarget : '/admin'
  if (destination === '/admin' && !hasContentAccess(adminUser)) {
    destination = '/admin/portfolio'
  }
  return { success: true, redirect: destination }
}

export async function logoutAdminAction() {
  await clearAdminSession()
  redirect('/admin/login')
}
