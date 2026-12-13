import type { NextRequest } from 'next/server'
import { getBlogByIdCached, getBlogBySlugCached } from '@/lib/db/cached-queries'
import { createBlogThumbnail } from '@/lib/blog-thumbnail'
import { errorResponse, handleRouteError } from '@/lib/cors'

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params
    const post =
      (await getBlogBySlugCached(slug)) ||
      (/^\d+$/.test(slug) ? await getBlogByIdCached(Number(slug)) : null)

    if (!post) {
      return errorResponse('Không tìm thấy bài viết bạn yêu cầu.', 404)
    }

    return createBlogThumbnail({
      title: post.title,
      authors: post.authors.map((author) => ({
        name: author.name,
        avatarUrl: author.avatar_url,
      })),
    })
  } catch (error) {
    return handleRouteError({ error, route: 'GET /api/og/blog/[slug]' })
  }
}
