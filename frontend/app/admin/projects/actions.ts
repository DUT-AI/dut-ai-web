'use server'

import { updateTag } from 'next/cache'
import { redirect } from 'next/navigation'
import {
  createProjectQuery,
  updateProjectQuery,
  deleteProjectQuery,
} from '@/features/projects/db/queries'
import { tryGetContentSession } from '@/lib/admin-auth'
import { actionFailureFromError } from '@/lib/errors/sanitizer'

export async function saveProjectAction(prevState: any, formData: FormData) {
  const auth = await tryGetContentSession('saveProjectAction')
  if (!auth.ok) return auth.failure

  const idStr = formData.get('id') as string
  const id = idStr ? parseInt(idStr, 10) : undefined

  const title = (formData.get('title') as string)?.trim()
  const description = (formData.get('description') as string)?.trim()
  const imageUrl = (formData.get('imageUrl') as string)?.trim()
  const features = (formData.get('features') as string)?.trim()
  const technologies = (formData.get('technologies') as string)?.trim()
  const demoUrl = (formData.get('demoUrl') as string)?.trim()
  const videoUrl = (formData.get('videoUrl') as string)?.trim()

  const userIdsRaw = formData.getAll('userIds') as string[]
  const rolesRaw = formData.getAll('roles') as string[]

  const members = userIdsRaw
    .map((uId, idx) => ({
      user_id: parseInt(uId, 10),
      role: rolesRaw[idx] || 'Member',
    }))
    .filter((m) => !isNaN(m.user_id))

  if (!title) {
    return { error: 'Tiêu đề dự án không được để trống.' }
  }

  try {
    if (id) {
      await updateProjectQuery(id, {
        title,
        description,
        image_url: imageUrl || undefined,
        features,
        technologies,
        demo_url: demoUrl || undefined,
        video_url: videoUrl || undefined,
        members,
      })
    } else {
      await createProjectQuery({
        title,
        description,
        image_url: imageUrl || undefined,
        features,
        technologies,
        demo_url: demoUrl || undefined,
        video_url: videoUrl || undefined,
        members,
      })
    }

    updateTag('projects')
    updateTag('homepage')
  } catch (error) {
    return actionFailureFromError(error, {
      layer: 'nextjs-action',
      actionOrRoute: 'saveProjectAction',
      fallbackCategory: 'INTERNAL_ERROR',
    })
  }

  redirect('/admin/projects')
}

export async function deleteProjectAction(id: number) {
  const auth = await tryGetContentSession('deleteProjectAction')
  if (!auth.ok) return auth.failure

  try {
    await deleteProjectQuery(id)
    updateTag('projects')
    updateTag('homepage')
  } catch (error) {
    return actionFailureFromError(error, {
      layer: 'nextjs-action',
      actionOrRoute: 'deleteProjectAction',
      fallbackCategory: 'INTERNAL_ERROR',
    })
  }

  redirect('/admin/projects')
}
