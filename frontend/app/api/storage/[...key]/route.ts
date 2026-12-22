import { getAdminSession } from '@/lib/admin-auth'
import { hasContentAccess } from '@/lib/enums/roles'
import { getFileFromMinIO } from '@/lib/minio'
import { getStorageAccess } from '@/features/storage/db/queries'
import { isValidStorageKey } from '@/lib/storage-keys'
import { handleRouteError } from '@/lib/cors'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ key: string[] }> }
const WEBSITE_FOLDERS = new Set([
  'blogs',
  'projects',
  'events',
  'moments',
  'posts',
  'generations',
  'introductions',
  'others',
])

async function serve(request: Request, context: Context, head = false) {
  const key = (await context.params).key.join('/')
  if (!isValidStorageKey(key) || !/^(ssd|hdd)\//.test(key)) {
    return new Response(null, { status: 400 })
  }
  const range = request.headers.get('range') || undefined
  if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range)) return new Response(null, { status: 416 })

  try {
    const publicAccess = await getStorageAccess(key)
    let session = publicAccess.is_public ? null : await getAdminSession()
    if (!publicAccess.is_public && !session?.authenticated) {
      return new Response(null, { status: 401 })
    }

    const object = await getFileFromMinIO(key, head ? undefined : range)
    const objectOwner = object.Metadata?.['owner-id']
    const isPublic =
      publicAccess.is_site_public ||
      (objectOwner
        ? publicAccess.public_owner_ids.includes(Number(objectOwner))
        : publicAccess.is_public && !publicAccess.has_private_reference)
    if (!isPublic) {
      session ??= await getAdminSession()
      if (!session.authenticated) {
        await object.Body?.transformToWebStream().cancel()
        return new Response(null, { status: 401 })
      }
      const ownerId = session?.user?.id?.toString()
      const ownerAccess = ownerId ? await getStorageAccess(key, Number(ownerId)) : null
      const contentAccess =
        WEBSITE_FOLDERS.has(key.split('/')[1]) && hasContentAccess(session?.user)
      if (
        !contentAccess &&
        !(ownerId && object.Metadata?.['owner-id'] === ownerId) &&
        !(!objectOwner && ownerAccess?.is_owner)
      ) {
        await object.Body?.transformToWebStream().cancel()
        return new Response(null, { status: 403 })
      }
    }
    if (!object.Body) return new Response(null, { status: 404 })

    const headers = new Headers({
      'Content-Type': object.ContentType || 'application/octet-stream',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'SAMEORIGIN',
      'Content-Security-Policy':
        object.ContentType === 'application/pdf'
          ? "frame-ancestors 'self'"
          : "sandbox; default-src 'none'; frame-ancestors 'self'",
      'Accept-Ranges': 'bytes',
      Vary: 'Cookie',
    })
    if (object.ETag) headers.set('ETag', object.ETag)
    if (head) {
      await object.Body.transformToWebStream().cancel()
      if (object.ContentLength !== undefined)
        headers.set('Content-Length', String(object.ContentLength))
      return new Response(null, { headers })
    }
    if (object.ContentLength !== undefined)
      headers.set('Content-Length', String(object.ContentLength))
    if (object.ContentRange) headers.set('Content-Range', object.ContentRange)
    const inline = /^(image\/(jpeg|png|gif|webp|avif)|application\/pdf)$/.test(
      object.ContentType || ''
    )
    const filename = encodeURIComponent(key.split('/').at(-1) || 'download')
    headers.set(
      'Content-Disposition',
      `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${filename}`
    )
    return new Response(object.Body.transformToWebStream(), {
      status: object.ContentRange ? 206 : 200,
      headers,
    })
  } catch (error) {
    const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode
    if (status === 404 || status === 416) return new Response(null, { status })
    return handleRouteError({ error, route: '/api/storage/[...key]' })
  }
}

export async function GET(request: Request, context: Context) {
  return serve(request, context)
}

export async function HEAD(request: Request, context: Context) {
  return serve(request, context, true)
}
