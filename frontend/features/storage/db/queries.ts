import { sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { storageObjectUrl } from '@/lib/storage-keys'

export async function getStorageAccess(key: string, userId = -1) {
  const url = storageObjectUrl(key)
  const resume = key.split('/')[1] === 'resumes'
  const pattern =
    url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + String.raw`($|[[:space:]]|[,)"'<>]|\])`
  const rows = await db.execute<{
    is_public: boolean
    is_owner: boolean
    is_site_public: boolean
    public_owner_ids: number[]
    has_private_reference: boolean
  }>(sql`
    WITH site_access AS (SELECT NOT ${resume} AND (
      EXISTS (SELECT 1 FROM blogs WHERE image_url = ${url} OR content ~ ${pattern}) OR
      EXISTS (SELECT 1 FROM projects WHERE image_url = ${url} OR description ~ ${pattern}) OR
      EXISTS (SELECT 1 FROM public_events WHERE img_url = ${url} OR description ~ ${pattern}) OR
      EXISTS (SELECT 1 FROM posts WHERE ${url} = ANY(img_urls) OR img_urls::text ~ ${pattern} OR description ~ ${pattern}) OR
      EXISTS (SELECT 1 FROM generations WHERE cover_image_url = ${url}) OR
      EXISTS (SELECT 1 FROM introductions WHERE content ~ ${pattern})
    ) AS allowed), public_owners AS (
      SELECT user_id FROM user_cv WHERE is_public AND
        (cv_file_url = ${url} OR (NOT ${resume} AND (avatar_url = ${url} OR bio ~ ${pattern})))
      UNION
      SELECT p.user_id FROM user_portfolio_projects p LEFT JOIN user_cv c ON c.user_id = p.user_id
        WHERE NOT ${resume} AND COALESCE(c.is_public, true) AND (p.image_url = ${url} OR p.description ~ ${pattern})
    )
    SELECT ((SELECT allowed FROM site_access) OR EXISTS (SELECT 1 FROM public_owners)) AS is_public,
    (SELECT allowed FROM site_access) AS is_site_public,
    ARRAY(SELECT user_id FROM public_owners) AS public_owner_ids,
    (
      EXISTS (SELECT 1 FROM user_cv WHERE NOT is_public AND
        (cv_file_url = ${url} OR avatar_url = ${url} OR bio ~ ${pattern})) OR
      EXISTS (SELECT 1 FROM user_portfolio_projects p JOIN user_cv c ON c.user_id = p.user_id
        WHERE NOT c.is_public AND (p.image_url = ${url} OR p.description ~ ${pattern}))
    ) AS has_private_reference,
    (
      EXISTS (SELECT 1 FROM user_cv WHERE user_id = ${userId} AND
        (avatar_url = ${url} OR cv_file_url = ${url} OR bio ~ ${pattern})) OR
      EXISTS (SELECT 1 FROM user_portfolio_projects WHERE user_id = ${userId} AND
        (image_url = ${url} OR description ~ ${pattern}))
    ) AS is_owner
  `)
  return rows[0]
}
