'use server'

import { revalidateTag } from 'next/cache'
import { redirect } from 'next/navigation'
import { updateIntroductionQuery, createIntroductionQuery } from '@/features/about/db/queries'
import { tryGetContentSession } from '@/lib/admin-auth'
import { actionFailureFromError } from '@/lib/errors/sanitizer'

export async function saveIntroductionAction(prevState: any, formData: FormData) {
  const auth = await tryGetContentSession('saveIntroductionAction')
  if (!auth.ok) return auth.failure

  const idStr = formData.get('id') as string
  const id = idStr ? parseInt(idStr, 10) : undefined
  const content = (formData.get('content') as string)?.trim()

  if (!content) {
    return { error: 'Nội dung giới thiệu không được để trống.' }
  }

  try {
    if (id) {
      await updateIntroductionQuery(id, content)
    } else {
      await createIntroductionQuery(content)
    }

    revalidateTag('introductions', 'homepage')
  } catch (error) {
    return actionFailureFromError(error, {
      layer: 'nextjs-action',
      actionOrRoute: 'saveIntroductionAction',
      fallbackCategory: 'INTERNAL_ERROR',
    })
  }

  redirect('/admin/introductions')
}
