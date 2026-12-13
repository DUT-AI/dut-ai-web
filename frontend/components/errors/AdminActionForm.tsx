'use client'

import React, { useState, useTransition } from 'react'
import ErrorNotice from '@/components/errors/ErrorNotice'
import {
  connectionErrorNotice,
  noticeFromActionResult,
  rethrowIfNextRedirect,
} from '@/lib/errors/client'
import type { UserFacingErrorNotice } from '@/lib/errors/types'

interface AdminActionFormProps {
  action: (prevState: unknown, formData: FormData) => Promise<unknown>
  className?: string
  children: React.ReactNode
}

/**
 * Client wrapper for Server-Action forms that preserves user-entered inputs on
 * failure and displays sanitized ErrorNotice feedback (including re-auth prompt).
 */
export default function AdminActionForm({ action, className, children }: AdminActionFormProps) {
  const [notice, setNotice] = useState<UserFacingErrorNotice | null>(null)
  const [pending, startTransition] = useTransition()

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    setNotice(null)

    startTransition(async () => {
      try {
        const result = await action(null, formData)
        const failure = noticeFromActionResult(result)
        if (failure) {
          setNotice(failure)
        }
      } catch (error) {
        rethrowIfNextRedirect(error)
        setNotice(connectionErrorNotice())
      }
    })
  }

  return (
    <form onSubmit={handleSubmit} className={className}>
      {notice && (
        <ErrorNotice
          message={notice.message}
          requiresReauth={notice.requiresReauth}
          className="mb-3 flex items-start gap-2.5 rounded-xl border border-red-500/20 bg-red-50/80 p-3 text-xs font-semibold text-red-600 dark:bg-red-950/40 dark:text-red-400"
        />
      )}
      <fieldset disabled={pending} className="contents">
        {children}
      </fieldset>
    </form>
  )
}
