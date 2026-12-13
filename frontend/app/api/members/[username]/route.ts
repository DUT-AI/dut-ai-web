import { NextRequest } from 'next/server'
import { getMemberPortfolioByUsername } from '@/features/users/db/queries'
import { jsonResponse, errorResponse, corsHeaders, handleRouteError } from '@/lib/cors'

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: corsHeaders() })
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ username: string }> }
) {
  try {
    const { username } = await params
    if (!username) {
      return errorResponse('Thiếu thông tin tên người dùng.', 400)
    }

    const portfolio = await getMemberPortfolioByUsername(username)
    if (!portfolio || !portfolio.isPublic) {
      return errorResponse('Không tìm thấy hồ sơ thành viên bạn yêu cầu.', 404)
    }

    return jsonResponse(portfolio)
  } catch (error) {
    return handleRouteError({ error, route: '/api/members/[username]' })
  }
}
