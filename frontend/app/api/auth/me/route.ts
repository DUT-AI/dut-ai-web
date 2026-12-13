import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { ACCESS_TOKEN_COOKIE, fetchCurrentSsoUser, isTokenValid } from '@/lib/auth-sso'
import { ERROR_COPY, ERROR_MESSAGES } from '@/lib/errors/catalog'
import { handleServerError } from '@/lib/errors/sanitizer'
import type { ErrorCategory } from '@/lib/errors/types'

function authFailure(
  status: number,
  message: string,
  category: ErrorCategory,
  requiresReauth = false
) {
  return NextResponse.json(
    {
      is_success: false,
      status_code: status,
      message,
      category,
      requiresReauth,
      data: null,
    },
    { status }
  )
}

export async function GET(request: Request) {
  const cookieStore = await cookies()

  // 1. Get access token from shared cookie
  let accessToken = cookieStore.get(ACCESS_TOKEN_COOKIE)?.value

  // 2. Localhost development fallback if no cookie is set in browser
  if (!accessToken && process.env.NODE_ENV !== 'production') {
    const authHeader = request.headers.get('authorization')
    if (authHeader?.startsWith('Bearer ')) {
      accessToken = authHeader.substring(7)
    } else {
      accessToken =
        request.headers.get('x-dev-access-token') || process.env.DEV_FALLBACK_ACCESS_TOKEN
    }
  }

  if (!accessToken) {
    return authFailure(401, ERROR_MESSAGES.AUTH_EXPIRED, 'AUTH_EXPIRED', true)
  }

  // 3. Fast Edge / Server token validity check
  if (!isTokenValid(accessToken)) {
    return authFailure(401, ERROR_MESSAGES.AUTH_EXPIRED, 'AUTH_EXPIRED', true)
  }

  // 4. Retrieve authoritative user profile from Central IdP
  let user
  try {
    user = await fetchCurrentSsoUser(accessToken)
  } catch (error) {
    const notice = handleServerError({
      error,
      layer: 'nextjs-api',
      actionOrRoute: 'GET /api/auth/me',
      fallbackCategory: 'SERVICE_UNAVAILABLE',
      safeMessage: ERROR_COPY.authUnavailable,
    })
    const status = notice.category === 'SERVICE_UNAVAILABLE' ? 503 : 500
    return authFailure(status, notice.message, notice.category, false)
  }

  if (!user) {
    return authFailure(401, ERROR_MESSAGES.AUTH_EXPIRED, 'AUTH_EXPIRED', true)
  }

  return NextResponse.json({
    is_success: true,
    status_code: 200,
    data: user,
    message: 'Lấy thông tin người dùng thành công',
  })
}
