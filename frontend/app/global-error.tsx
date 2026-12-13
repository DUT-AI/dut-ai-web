'use client'

import { useEffect } from 'react'
import { ACTION_LABELS, ERROR_COPY } from '@/lib/errors/catalog'
import { createDiagnosticErrorRecord, logDiagnosticError } from '@/lib/errors/sanitizer'

/**
 * Last-resort boundary for failures in the root layout. It replaces the document,
 * so it must define its own <html> and <body> and cannot rely on global styles.
 */
export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string }
  retry: () => void
}) {
  useEffect(() => {
    logDiagnosticError(
      createDiagnosticErrorRecord({
        layer: 'nextjs-ssr',
        actionOrRoute: 'app/global-error.tsx',
        category: 'INTERNAL_ERROR',
        error,
      })
    )
  }, [error])

  return (
    <html lang="vi">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#f8fafc',
          color: '#0f172a',
          fontFamily:
            'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
          padding: '24px',
        }}
      >
        <main
          style={{
            width: '100%',
            maxWidth: '520px',
            borderRadius: '24px',
            border: '1px solid #e2e8f0',
            background: '#ffffff',
            padding: '40px 32px',
            textAlign: 'center',
            boxShadow: '0 10px 30px rgba(15, 23, 42, 0.06)',
          }}
        >
          <h1 style={{ margin: 0, fontSize: '24px', fontWeight: 700 }}>
            {ERROR_COPY.pageErrorTitle}
          </h1>
          <p style={{ marginTop: '12px', fontSize: '14px', lineHeight: 1.6, color: '#475569' }}>
            {ERROR_COPY.pageErrorDescription}
          </p>

          <div
            style={{
              marginTop: '28px',
              display: 'flex',
              flexWrap: 'wrap',
              gap: '12px',
              justifyContent: 'center',
            }}
          >
            <button
              type="button"
              onClick={() => retry()}
              style={{
                cursor: 'pointer',
                border: 'none',
                borderRadius: '12px',
                background: '#2563eb',
                color: '#ffffff',
                padding: '10px 20px',
                fontSize: '14px',
                fontWeight: 600,
              }}
            >
              {ACTION_LABELS.retry}
            </button>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/"
              style={{
                borderRadius: '12px',
                border: '1px solid #cbd5e1',
                color: '#334155',
                padding: '10px 20px',
                fontSize: '14px',
                fontWeight: 600,
                textDecoration: 'none',
              }}
            >
              {ACTION_LABELS.home}
            </a>
          </div>
        </main>
      </body>
    </html>
  )
}
