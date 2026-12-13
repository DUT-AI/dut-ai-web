import { NextRequest } from 'next/server'
import { getIntroductionByIdQuery } from '@/lib/db/queries'
import { jsonResponse, errorResponse, corsHeaders, handleRouteError } from '@/lib/cors'

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: corsHeaders() })
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const introId = parseInt(id, 10)
    if (isNaN(introId)) {
      return errorResponse('Mã nội dung giới thiệu không hợp lệ.', 400)
    }

    const data = await getIntroductionByIdQuery(introId)
    if (!data) {
      return errorResponse('Không tìm thấy nội dung giới thiệu bạn yêu cầu.', 404)
    }

    return jsonResponse(data)
  } catch (error) {
    return handleRouteError({ error, route: '/api/introductions/[id]' })
  }
}
