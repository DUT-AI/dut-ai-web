import { NextRequest, NextResponse } from 'next/server'
import { uploadToMinIO } from '@/lib/minio'
import { getAdminSession } from '@/lib/admin-auth'
import { errorResponse, noticeResponse } from '@/lib/cors'
import { ERROR_COPY, ERROR_MESSAGES } from '@/lib/errors/catalog'
import { handleServerError } from '@/lib/errors/sanitizer'

export const dynamic = 'force-dynamic'

const MAX_MANAGED_IMAGE_SIZE = 5 * 1024 * 1024
const ALLOWED_MANAGED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/avif',
])

export async function POST(req: NextRequest) {
  try {
    const session = await getAdminSession()
    if (!session.authenticated) {
      return errorResponse(ERROR_MESSAGES.AUTH_EXPIRED, 401)
    }

    const formData = await req.formData()
    const file = formData.get('file') as File | null
    const requestedFolder = formData.get('folder')
    const folder =
      requestedFolder === 'events' ||
      requestedFolder === 'moments' ||
      requestedFolder === 'projects'
        ? requestedFolder
        : 'uploads'

    if (!file) {
      return errorResponse('Vui lòng chọn tệp cần tải lên.', 400)
    }

    if (folder !== 'uploads') {
      if (!ALLOWED_MANAGED_IMAGE_TYPES.has(file.type)) {
        return errorResponse('Chỉ hỗ trợ ảnh JPEG, PNG, GIF, WebP hoặc AVIF.', 415)
      }
      if (file.size === 0 || file.size > MAX_MANAGED_IMAGE_SIZE) {
        return errorResponse('Ảnh phải có dung lượng lớn hơn 0 và không quá 5 MB.', 413)
      }
    }

    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    const result = await uploadToMinIO(
      buffer,
      file.name,
      file.type || 'application/octet-stream',
      folder,
      session.user?.id?.toString()
    )

    return NextResponse.json({
      success: true,
      url: result.url,
      filename: file.name,
    })
  } catch (error) {
    const notice = handleServerError({
      error,
      layer: 'nextjs-api',
      actionOrRoute: 'POST /api/upload',
      fallbackCategory: 'SERVICE_UNAVAILABLE',
      safeMessage: ERROR_COPY.uploadUnavailable,
    })
    return noticeResponse(notice, notice.category === 'SERVICE_UNAVAILABLE' ? 503 : 500)
  }
}
