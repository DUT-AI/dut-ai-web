import { NextRequest } from 'next/server'
import { getProjectByIdQuery } from '@/lib/db/queries'
import { db, projects } from '@/lib/db'
import { eq } from 'drizzle-orm'
import { jsonResponse, errorResponse, corsHeaders, handleRouteError } from '@/lib/cors'

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: corsHeaders() })
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const projectId = parseInt(id, 10)
    if (isNaN(projectId)) {
      return errorResponse('Mã dự án không hợp lệ.', 400)
    }

    const data = await getProjectByIdQuery(projectId)
    if (!data) {
      return errorResponse('Không tìm thấy dự án bạn yêu cầu.', 404)
    }

    return jsonResponse(data)
  } catch (error) {
    return handleRouteError({ error, route: '/api/projects/[id]' })
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const projectId = parseInt(id, 10)
    if (isNaN(projectId)) {
      return errorResponse('Mã dự án không hợp lệ.', 400)
    }

    await db.delete(projects).where(eq(projects.id, projectId))
    return jsonResponse({ message: 'Project deleted successfully' })
  } catch (error) {
    return handleRouteError({ error, route: '/api/projects/[id]' })
  }
}
