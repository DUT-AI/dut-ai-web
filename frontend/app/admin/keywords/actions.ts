'use server'

import { revalidateTag } from 'next/cache'
import { redirect } from 'next/navigation'
import {
  createKeywordQuery,
  updateKeywordQuery,
  deleteKeywordQuery,
} from '@/features/blog/keywords/queries'
import { tryGetContentSession } from '@/lib/admin-auth'
import { actionFailureFromError } from '@/lib/errors/sanitizer'

export async function saveKeywordAction(prevState: any, formData: FormData) {
  const auth = await tryGetContentSession('saveKeywordAction')
  if (!auth.ok) return auth.failure

  const idStr = formData.get('id') as string
  const id = idStr ? parseInt(idStr, 10) : undefined
  const keywordName = (formData.get('keywordName') as string)?.trim()

  if (!keywordName) {
    return { error: 'Tên từ khóa không được để trống.' }
  }

  try {
    if (id) {
      await updateKeywordQuery(id, keywordName)
    } else {
      await createKeywordQuery(keywordName)
    }

    revalidateTag('blogs', 'default')
  } catch (error) {
    return actionFailureFromError(error, {
      layer: 'nextjs-action',
      actionOrRoute: 'saveKeywordAction',
      fallbackCategory: 'INTERNAL_ERROR',
    })
  }

  redirect('/admin/keywords')
}

export async function deleteKeywordAction(id: number) {
  const auth = await tryGetContentSession('deleteKeywordAction')
  if (!auth.ok) return auth.failure

  try {
    await deleteKeywordQuery(id)
    revalidateTag('blogs', 'default')
  } catch (error) {
    return actionFailureFromError(error, {
      layer: 'nextjs-action',
      actionOrRoute: 'deleteKeywordAction',
      fallbackCategory: 'INTERNAL_ERROR',
    })
  }

  redirect('/admin/keywords')
}
