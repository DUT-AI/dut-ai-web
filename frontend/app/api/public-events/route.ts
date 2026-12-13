import { getPublicEventsQuery } from '@/lib/db/queries'
import { jsonResponse, errorResponse, corsHeaders, handleRouteError } from '@/lib/cors'

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: corsHeaders() })
}

export async function GET() {
  try {
    const data = await getPublicEventsQuery()
    return jsonResponse(data)
  } catch (error) {
    return handleRouteError({ error, route: '/api/public-events' })
  }
}
