import { getManageUsers } from '@/lib/manage-users'
import { jsonResponse, errorResponse, corsHeaders, handleRouteError } from '@/lib/cors'

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: corsHeaders() })
}

export async function GET() {
  try {
    const data = await getManageUsers()
    return jsonResponse(
      data.map(({ email: _email, phone_number: _phone, discord_id: _discord, ...user }) => user)
    )
  } catch (error) {
    return handleRouteError({ error, route: '/api/users' })
  }
}
