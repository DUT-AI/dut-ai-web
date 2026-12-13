import { NextRequest } from 'next/server'
import { getBlogBySlugQuery } from '@/lib/db/queries'
import { jsonResponse, errorResponse, corsHeaders, handleRouteError } from '@/lib/cors'

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: corsHeaders() })
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params
    if (!slug) {
      return errorResponse('Đường dẫn bài viết không được để trống.', 400)
    }

    const data = await getBlogBySlugQuery(decodeURIComponent(slug))
    if (!data) {
      return errorResponse('Không tìm thấy bài viết bạn yêu cầu.', 404)
    }

    return jsonResponse(data)
  } catch (error) {
    return handleRouteError({ error, route: '/api/blogs/by-slug/[slug]' })
  }
}
