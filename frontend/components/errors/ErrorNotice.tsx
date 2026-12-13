'use client'

import Link from 'next/link'
import { AlertCircle } from 'lucide-react'
import { reauthActionDescriptor } from '@/lib/errors/client'

interface ErrorNoticeProps {
  message: string | null
  requiresReauth?: boolean
  className?: string
  redirectTo?: string
}

/**
 * Inline friendly error message with an optional direct re-authentication action.
 * Renders only sanitized copy — callers must pass a notice message, never raw errors.
 */
export default function ErrorNotice({
  message,
  requiresReauth = false,
  className,
  redirectTo,
}: ErrorNoticeProps) {
  if (!message) return null

  const reauth = requiresReauth ? reauthActionDescriptor(redirectTo) : null

  return (
    <div
      role="alert"
      className={
        className ??
        'flex items-start gap-3 rounded-2xl border border-red-500/20 bg-red-50/80 p-4 text-sm font-semibold text-red-600 dark:bg-red-950/40 dark:text-red-400'
      }
    >
      <AlertCircle className="mt-0.5 h-5 w-5 flex-shrink-0" />
      <div className="space-y-2">
        <p>{message}</p>
        {reauth && (
          <Link
            href={reauth.href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-red-700"
          >
            {reauth.label}
          </Link>
        )}
      </div>
    </div>
  )
}
