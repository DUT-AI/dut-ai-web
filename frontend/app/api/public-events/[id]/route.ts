import { NextRequest } from 'next/server'
import { getPublicEventByIdQuery } from '@/lib/db/queries'
import { jsonResponse, errorResponse, corsHeaders, handleRouteError } from '@/lib/cors'

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: corsHeaders() })
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const eventId = Number(id)
    if (!/^\d+$/.test(id) || !Number.isSafeInteger(eventId) || eventId <= 0) {
      return errorResponse('Mã sự kiện không hợp lệ.', 400)
    }

    const data = await getPublicEventByIdQuery(eventId)
    if (!data) {
      return errorResponse('Không tìm thấy sự kiện bạn yêu cầu.', 404)
    }

    return jsonResponse(data)
  } catch (error) {
    return handleRouteError({ error, route: '/api/public-events/[id]' })
  }
}
