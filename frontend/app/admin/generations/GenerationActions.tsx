'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, RefreshCw, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { noticeFromActionResult, toastOptionsForNotice } from '@/lib/errors/client'
import { deleteGenerationAction, syncManageUsersAction } from './actions'

export function SyncManageUsersButton() {
  const [pending, startTransition] = useTransition()

  const handleSync = () => {
    startTransition(async () => {
      const result = await syncManageUsersAction()
      const notice = noticeFromActionResult(result)
      if (notice) {
        toast.error(notice.message, toastOptionsForNotice(notice))
      }
    })
  }

  return (
    <Button
      type="button"
      variant="outline"
      className="gap-2"
      disabled={pending}
      onClick={handleSync}
    >
      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
      {pending ? 'Đang đồng bộ...' : 'Đồng bộ user'}
    </Button>
  )
}

export function DeleteGenerationButton({ id, name }: { id: number; name: string }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  const handleDelete = () => {
    if (!window.confirm(`Bạn có chắc muốn xóa album “${name}”?`)) return

    startTransition(async () => {
      const result = await deleteGenerationAction(id)
      const notice = noticeFromActionResult(result)
      if (notice) {
        toast.error(notice.message, toastOptionsForNotice(notice))
        return
      }
      toast.success('Đã xóa album.')
      router.refresh()
    })
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="h-8 w-8 text-red-600 hover:text-red-700"
      disabled={pending}
      onClick={handleDelete}
      aria-label={`Xóa album ${name}`}
    >
      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
    </Button>
  )
}
