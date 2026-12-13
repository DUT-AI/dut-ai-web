'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import ErrorNotice from '@/components/errors/ErrorNotice'
import { noticeFromActionResult } from '@/lib/errors/client'
import type { UserFacingErrorNotice } from '@/lib/errors/types'
import { deletePostAction, deletePublicEventAction } from './actions'

interface DeleteEventItemButtonProps {
  id: number
  kind: 'event' | 'moment'
  title: string
}

export default function DeleteEventItemButton({ id, kind, title }: DeleteEventItemButtonProps) {
  const router = useRouter()
  const [notice, setNotice] = useState<UserFacingErrorNotice | null>(null)
  const [pending, startTransition] = useTransition()

  const handleDelete = () => {
    const label = kind === 'event' ? 'sự kiện' : 'khoảnh khắc'
    if (!window.confirm(`Bạn có chắc muốn xóa ${label} “${title}”?`)) return

    setNotice(null)
    startTransition(async () => {
      const result =
        kind === 'event' ? await deletePublicEventAction(id) : await deletePostAction(id)

      const failure = noticeFromActionResult(result)
      if (failure) {
        setNotice(failure)
        return
      }
      router.refresh()
    })
  }

  return (
    <div className="inline-flex flex-col items-end gap-1">
      <Button
        variant="destructive"
        size="sm"
        className="h-8 gap-1 text-xs"
        type="button"
        disabled={pending}
        onClick={handleDelete}
      >
        {pending ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Trash2 className="h-3.5 w-3.5" />
        )}
        <span>{pending ? 'Đang xóa...' : 'Xóa'}</span>
      </Button>
      {notice && (
        <ErrorNotice
          message={notice.message}
          requiresReauth={notice.requiresReauth}
          className="max-w-56 rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-right text-xs text-red-600 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-400"
        />
      )}
    </div>
  )
}
