'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { tryGetContentSession } from '@/lib/admin-auth'
import { getManageUsers } from '@/lib/manage-users'
import { actionFailureFromError, SafeUserError } from '@/lib/errors/sanitizer'
import {
  createGenerationQuery,
  deleteGenerationQuery,
  updateGenerationQuery,
} from '@/features/generations/db/queries'
import type { SaveGenerationInput } from '@/features/generations/db/types'

function parsePayload(formData: FormData): SaveGenerationInput {
  const raw = formData.get('payload')
  if (typeof raw !== 'string') {
    throw new SafeUserError({
      category: 'VALIDATION_ERROR',
      message: 'Dữ liệu album không hợp lệ.',
    })
  }

  let payload: SaveGenerationInput
  try {
    payload = JSON.parse(raw) as SaveGenerationInput
  } catch {
    throw new SafeUserError({
      category: 'VALIDATION_ERROR',
      message: 'Dữ liệu album không hợp lệ.',
    })
  }

  if (!payload.name?.trim()) {
    throw new SafeUserError({
      category: 'VALIDATION_ERROR',
      message: 'Tên thế hệ không được để trống.',
    })
  }
  if (!payload.slug?.trim()) {
    throw new SafeUserError({
      category: 'VALIDATION_ERROR',
      message: 'Slug không được để trống.',
    })
  }
  if (!Array.isArray(payload.departments)) payload.departments = []
  if (payload.departments.some((department) => !department.name?.trim())) {
    throw new SafeUserError({
      category: 'VALIDATION_ERROR',
      message: 'Tên phòng ban không được để trống.',
    })
  }

  return payload
}

export async function saveGenerationAction(_previousState: unknown, formData: FormData) {
  const auth = await tryGetContentSession('saveGenerationAction')
  if (!auth.ok) return auth.failure

  try {
    const payload = parsePayload(formData)
    const idValue = formData.get('id')
    const id = typeof idValue === 'string' && idValue ? Number(idValue) : undefined

    if (id && Number.isFinite(id)) await updateGenerationQuery(id, payload)
    else await createGenerationQuery(payload)

    revalidatePath('/about')
    revalidatePath('/admin/generations')
  } catch (error) {
    return actionFailureFromError(error, {
      layer: 'nextjs-action',
      actionOrRoute: 'saveGenerationAction',
      fallbackCategory: 'INTERNAL_ERROR',
    })
  }

  redirect('/admin/generations')
}

export async function deleteGenerationAction(id: number) {
  const auth = await tryGetContentSession('deleteGenerationAction')
  if (!auth.ok) return auth.failure

  try {
    await deleteGenerationQuery(id)
    revalidatePath('/about')
    revalidatePath('/admin/generations')
  } catch (error) {
    return actionFailureFromError(error, {
      layer: 'nextjs-action',
      actionOrRoute: 'deleteGenerationAction',
      fallbackCategory: 'INTERNAL_ERROR',
    })
  }

  redirect('/admin/generations')
}

export async function syncManageUsersAction() {
  const auth = await tryGetContentSession('syncManageUsersAction')
  if (!auth.ok) return auth.failure

  try {
    await getManageUsers({ forceRefresh: true })
    revalidatePath('/admin/generations')
  } catch (error) {
    return actionFailureFromError(error, {
      layer: 'nextjs-action',
      actionOrRoute: 'syncManageUsersAction',
      fallbackCategory: 'SERVICE_UNAVAILABLE',
    })
  }

  redirect('/admin/generations?synced=1')
}
