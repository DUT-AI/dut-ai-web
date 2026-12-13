'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import ErrorNotice from '@/components/errors/ErrorNotice'
import {
  connectionErrorNotice,
  noticeFromActionResult,
  rethrowIfNextRedirect,
} from '@/lib/errors/client'
import type { UserFacingErrorNotice } from '@/lib/errors/types'

interface AdminDeleteButtonProps {
  action: () => Promise<unknown>
  confirmMessage?: string
}

/**
 * Reusable delete trigger for Server-Component admin tables. Surfaces sanitized
 * action failures (including session expiration) instead of discarding return values.
 */
export default function AdminDeleteButton({ action, confirmMessage }: AdminDeleteButtonProps) {
  const router = useRouter()
  const [notice, setNotice] = useState<UserFacingErrorNotice | null>(null)
  const [pending, startTransition] = useTransition()

  const handleDelete = () => {
    if (confirmMessage && !window.confirm(confirmMessage)) return

    setNotice(null)
    startTransition(async () => {
      try {
        const result = await action()
        const failure = noticeFromActionResult(result)
        if (failure) {
          setNotice(failure)
          return
        }
        router.refresh()
      } catch (error) {
        rethrowIfNextRedirect(error)
        setNotice(connectionErrorNotice())
      }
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
          className="max-w-60 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-left text-xs text-red-600 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-400"
        />
      )}
    </div>
  )
}
