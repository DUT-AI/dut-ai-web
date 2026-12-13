'use server'

import { revalidateTag } from 'next/cache'
import { redirect } from 'next/navigation'
import { createBlogQuery, updateBlogQuery, deleteBlogQuery } from '@/features/blog/db/queries'
import { createKeywordQuery } from '@/features/blog/keywords/queries'
import { db } from '@/lib/db'
import { tryGetContentSession } from '@/lib/admin-auth'
import { actionFailureFromError } from '@/lib/errors/sanitizer'

export async function saveBlogAction(prevState: any, formData: FormData) {
  const auth = await tryGetContentSession('saveBlogAction')
  if (!auth.ok) return auth.failure

  const idStr = formData.get('id') as string
  const id = idStr ? parseInt(idStr, 10) : undefined

  const title = (formData.get('title') as string)?.trim()
  const slug = (formData.get('slug') as string)?.trim()
  const summary = (formData.get('summary') as string)?.trim()
  const content = (formData.get('content') as string)?.trim() || ''
  const imageRaw = formData.get('image')
  const image = imageRaw instanceof File && imageRaw.size > 0 ? imageRaw : undefined
  const imageUrlRaw = (formData.get('imageUrl') as string)?.trim()
  const imageUrl = imageUrlRaw || null

  const authorIdsRaw = formData.getAll('authorIds') as string[]
  const authorIds = authorIdsRaw.map((x) => parseInt(x, 10)).filter((x) => !isNaN(x))

  const keywordIdsRaw = formData.getAll('keywordIds') as string[]
  const keywordIds = keywordIdsRaw.map((x) => parseInt(x, 10)).filter((x) => !isNaN(x))

  if (!title) {
    return { error: 'Tiêu đề bài viết không được để trống.' }
  }
  if (!slug) {
    return { error: 'Đường dẫn (Slug) bài viết không được để trống.' }
  }

  try {
    if (id) {
      await updateBlogQuery(id, {
        title,
        slug,
        summary,
        content,
        image,
        imageUrl: image ? undefined : imageUrl ? imageUrl : null,
        authorIds,
        keywordIds,
      })
    } else {
      await createBlogQuery({
        title,
        slug,
        summary,
        content,
        image,
        imageUrl: image ? undefined : imageUrl,
        authorIds,
        keywordIds,
      })
    }

    revalidateTag('blogs', 'max')
    revalidateTag('homepage', 'max')
  } catch (error) {
    return actionFailureFromError(error, {
      layer: 'nextjs-action',
      actionOrRoute: 'saveBlogAction',
      fallbackCategory: 'INTERNAL_ERROR',
    })
  }

  redirect('/admin/blogs')
}

export async function deleteBlogAction(id: number) {
  const auth = await tryGetContentSession('deleteBlogAction')
  if (!auth.ok) return auth.failure

  try {
    await deleteBlogQuery(id)
    revalidateTag('blogs', 'max')
    revalidateTag('homepage', 'max')
  } catch (error) {
    return actionFailureFromError(error, {
      layer: 'nextjs-action',
      actionOrRoute: 'deleteBlogAction',
      fallbackCategory: 'INTERNAL_ERROR',
    })
  }

  redirect('/admin/blogs')
}

export async function createKeywordInlineAction(keywordName: string) {
  const auth = await tryGetContentSession('createKeywordInlineAction')
  if (!auth.ok) return auth.failure

  const cleanName = keywordName.trim()
  if (!cleanName) {
    return { error: 'Tên từ khóa không được để trống.' }
  }

  try {
    const newId = await createKeywordQuery(cleanName)
    revalidateTag('blogs', 'default')
    return {
      data: {
        id: newId,
        keyword_name: cleanName,
        number_blog_contain: 0,
      },
    }
  } catch (error) {
    return actionFailureFromError(error, {
      layer: 'nextjs-action',
      actionOrRoute: 'createKeywordInlineAction',
      fallbackCategory: 'INTERNAL_ERROR',
    })
  }
}
