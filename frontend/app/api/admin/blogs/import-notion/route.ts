import { NextRequest, NextResponse } from 'next/server'
import { getAdminSession } from '@/lib/admin-auth'
import { uploadToMinIO } from '@/lib/minio'
import { getBlogBySlugQuery } from '@/features/blog/db/queries'
import { parseNotionZip, rewriteMarkdownImageUrls } from '@/lib/notion/zip-parser'
import { errorResponse, noticeResponse } from '@/lib/cors'
import { ERROR_COPY, ERROR_MESSAGES } from '@/lib/errors/catalog'
import { handleServerError } from '@/lib/errors/sanitizer'

export const dynamic = 'force-dynamic'

const MAX_ZIP_SIZE = 100 * 1024 * 1024 // 100MB

export async function POST(req: NextRequest) {
  try {
    const session = await getAdminSession()
    if (!session.authenticated) {
      return errorResponse(ERROR_MESSAGES.AUTH_EXPIRED, 401)
    }

    const formData = await req.formData()
    const file = formData.get('file') as File | null

    if (!file) {
      return errorResponse('Vui lòng chọn tệp ZIP xuất từ Notion.', 400)
    }

    // Check size limit
    if (file.size > MAX_ZIP_SIZE) {
      return errorResponse('Dung lượng tệp ZIP vượt quá giới hạn cho phép (tối đa 100 MB).', 413)
    }

    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    // 1. Parse ZIP archive in-memory
    let parsed
    try {
      parsed = await parseNotionZip(buffer)
    } catch (parseError) {
      console.error('Failed to parse Notion ZIP:', parseError)
      return errorResponse(
        'Tệp ZIP không chứa nội dung Markdown hợp lệ từ Notion. Vui lòng kiểm tra lại tệp.',
        422
      )
    }

    // 2. Upload extracted image assets to MinIO (blogs/ folder) with bounded concurrency
    const urlMapping = new Map<string, string>()
    const uploadWarnings: string[] = []
    const UPLOAD_CONCURRENCY = 4

    for (let i = 0; i < parsed.images.length; i += UPLOAD_CONCURRENCY) {
      const batch = parsed.images.slice(i, i + UPLOAD_CONCURRENCY)
      await Promise.all(
        batch.map(async (img) => {
          try {
            const uploadResult = await uploadToMinIO(
              img.buffer,
              img.fileName,
              img.mimeType,
              'blogs'
            )
            urlMapping.set(img.zipPath, uploadResult.url)
            urlMapping.set(img.normalizedPath, uploadResult.url)
          } catch (uploadErr) {
            console.error('Failed to upload extracted Notion image:', uploadErr)
            uploadWarnings.push(`Không thể tải ảnh "${img.fileName}" lên. Vui lòng thử lại sau.`)
          }
        })
      )
    }

    // 3. Rewrite Markdown image URLs to public MinIO URLs
    const rewrittenContent = rewriteMarkdownImageUrls(parsed.markdownContent, urlMapping)

    // 4. Check if the generated slug already exists
    let isSlugDuplicate = false
    try {
      const existing = await getBlogBySlugQuery(parsed.slug)
      if (existing) {
        isSlugDuplicate = true
      }
    } catch (dbErr) {
      console.error('Failed to check existing slug:', dbErr)
    }

    const warnings = [...uploadWarnings]
    if (isSlugDuplicate) {
      warnings.push(`Slug "${parsed.slug}" đã tồn tại. Vui lòng chỉnh sửa slug trước khi lưu.`)
    }

    return NextResponse.json({
      success: true,
      title: parsed.title,
      slug: parsed.slug,
      isSlugDuplicate,
      summary: parsed.summary,
      content: rewrittenContent,
      imagesCount: urlMapping.size > 0 ? parsed.images.length : 0,
      warnings,
    })
  } catch (error) {
    const notice = handleServerError({
      error,
      layer: 'nextjs-api',
      actionOrRoute: 'POST /api/admin/blogs/import-notion',
      fallbackCategory: 'INTERNAL_ERROR',
      safeMessage: ERROR_COPY.importUnavailable,
    })
    return noticeResponse(notice, notice.category === 'SERVICE_UNAVAILABLE' ? 503 : 500)
  }
}
