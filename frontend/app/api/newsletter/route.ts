import type { NextRequest } from 'next/server'
import { NewsletterAPI } from 'pliny/newsletter'
import siteMetadata from '@/data/siteMetadata'
import { errorResponse, handleRouteError } from '@/lib/cors'

export const dynamic = 'force-static'

const handler = NewsletterAPI({
  // @ts-ignore
  provider: siteMetadata.newsletter.provider,
})

async function handleNewsletter(request: NextRequest, context: unknown) {
  try {
    const response = (await handler(request, context)) as Response
    if (response.status < 400) return response

    let payload: { error?: unknown; message?: unknown } | null = null
    try {
      payload = (await response.clone().json()) as { error?: unknown; message?: unknown }
    } catch {
      payload = null
    }

    if (response.status === 400) {
      return errorResponse('Vui lòng nhập địa chỉ email hợp lệ.', 400)
    }

    if (response.status < 500) {
      return errorResponse(
        'Không thể đăng ký nhận bản tin lúc này. Vui lòng kiểm tra lại thông tin.',
        response.status
      )
    }

    return handleRouteError({
      error:
        payload?.error ?? payload?.message ?? new Error(`Newsletter status ${response.status}`),
      route: `${request.method} /api/newsletter`,
      fallbackCategory: 'SERVICE_UNAVAILABLE',
    })
  } catch (error) {
    return handleRouteError({
      error,
      route: `${request.method} /api/newsletter`,
      fallbackCategory: 'SERVICE_UNAVAILABLE',
    })
  }
}

export { handleNewsletter as GET, handleNewsletter as POST }
