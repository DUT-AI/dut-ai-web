import { NextRequest } from 'next/server'
import { getFeaturedBlogsQuery } from '@/lib/db/queries'
import { jsonResponse, errorResponse, corsHeaders, handleRouteError } from '@/lib/cors'

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: corsHeaders() })
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const limit = parseInt(searchParams.get('limit') || '5', 10)

    const data = await getFeaturedBlogsQuery(limit)
    return jsonResponse(data)
  } catch (error) {
    return handleRouteError({ error, route: '/api/blogs/top-viewed' })
  }
}
