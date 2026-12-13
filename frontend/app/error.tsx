'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { AlertTriangle, Home, RotateCcw } from 'lucide-react'
import { ACTION_LABELS, ERROR_COPY } from '@/lib/errors/catalog'
import { createDiagnosticErrorRecord, logDiagnosticError } from '@/lib/errors/sanitizer'

export default function Error({
  error,
  retry,
}: {
  error: Error & { digest?: string }
  retry: () => void
}) {
  useEffect(() => {
    // Full diagnostics stay in the browser/container console — never on screen.
    logDiagnosticError(
      createDiagnosticErrorRecord({
        layer: 'nextjs-ssr',
        actionOrRoute: 'app/error.tsx',
        category: 'INTERNAL_ERROR',
        error,
      })
    )
  }, [error])

  return (
    <main className="flex min-h-[70vh] items-center justify-center px-4 py-16">
      <div className="w-full max-w-lg rounded-3xl border border-amber-200 bg-white p-8 text-center shadow-sm dark:border-amber-900/50 dark:bg-slate-900">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
          <AlertTriangle className="h-7 w-7" />
        </div>

        <h1 className="mt-5 text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
          {ERROR_COPY.pageErrorTitle}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-gray-600 dark:text-gray-400">
          {ERROR_COPY.pageErrorDescription}
        </p>

        <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
          <button
            type="button"
            onClick={() => retry()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 focus-visible:outline-none"
          >
            <RotateCcw className="h-4 w-4" />
            {ACTION_LABELS.retry}
          </button>
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-gray-300 px-5 py-2.5 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
          >
            <Home className="h-4 w-4" />
            {ACTION_LABELS.home}
          </Link>
        </div>
      </div>
    </main>
  )
}
