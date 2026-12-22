'use client'

import { useState, useTransition } from 'react'
import Image from '@/components/common/Image'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Upload, Loader2, ArrowLeft } from 'lucide-react'
import Link from 'next/link'
import { savePublicEventAction } from './actions'
import ErrorNotice from '@/components/errors/ErrorNotice'
import { noticeFromActionResult, parseErrorResponse } from '@/lib/errors/client'
import { toUserFacingNotice } from '@/lib/errors/sanitizer'
import { ERROR_COPY } from '@/lib/errors/catalog'
import type { PublicEvent } from '@/features/events/db/types'

interface PublicEventFormProps {
  initialEvent?: PublicEvent | null
}

export default function PublicEventForm({ initialEvent }: PublicEventFormProps) {
  const [title, setTitle] = useState(initialEvent?.title || '')
  const [summary, setSummary] = useState(initialEvent?.summary || '')
  const [description, setDescription] = useState(initialEvent?.description || '')
  const [imgUrl, setImgUrl] = useState(initialEvent?.img_url || '')
  const [location, setLocation] = useState(initialEvent?.location || '')
  const [registerLink, setRegisterLink] = useState(initialEvent?.register_link || '')
  const [facebookUrl, setFacebookUrl] = useState(initialEvent?.facebook_url || '')
  const [eventsDate, setEventsDate] = useState(
    initialEvent?.events_date ? initialEvent.events_date.replace(' ', 'T').slice(0, 16) : ''
  )
  const [tags, setTags] = useState(initialEvent?.tags?.join(', ') || '')

  const [uploading, setUploading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [requiresReauth, setRequiresReauth] = useState(false)
  const [isPending, startTransition] = useTransition()

  // Handle image upload
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''

    setUploading(true)
    setErrorMessage(null)
    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('folder', 'events')

      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      })

      const data = await res.json()
      if (!res.ok) {
        const notice = await parseErrorResponse(res)
        setErrorMessage(notice.message)
        setRequiresReauth(notice.category === 'AUTH_EXPIRED')
        return
      }

      setImgUrl(data.url)
    } catch (err) {
      const notice = toUserFacingNotice(err, {
        fallbackCategory: 'SERVICE_UNAVAILABLE',
        safeMessage: ERROR_COPY.uploadUnavailable,
      })
      setErrorMessage(notice.message)
      setRequiresReauth(notice.category === 'AUTH_EXPIRED')
    } finally {
      setUploading(false)
    }
  }

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setErrorMessage(null)
    setRequiresReauth(false)

    const formData = new FormData(e.currentTarget)

    startTransition(async () => {
      const res = await savePublicEventAction(null, formData)
      const notice = noticeFromActionResult(res)
      if (notice) {
        setErrorMessage(notice.message)
        setRequiresReauth(notice.category === 'AUTH_EXPIRED')
      }
    })
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-4xl space-y-8">
      <div className="flex items-center justify-between">
        <Link
          href="/admin/events"
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Quay lại danh sách</span>
        </Link>

        <Button type="submit" disabled={isPending || uploading} className="gap-2 px-6">
          {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>{initialEvent ? 'Cập nhật sự kiện' : 'Lưu sự kiện'}</span>
        </Button>
      </div>

      <ErrorNotice message={errorMessage} requiresReauth={requiresReauth} />

      {initialEvent?.id && <input type="hidden" name="id" value={initialEvent.id} />}

      <div className="space-y-6 rounded-3xl border border-slate-200/80 bg-white/80 p-6 shadow-sm backdrop-blur-xl sm:p-8 dark:border-white/10 dark:bg-slate-900/80">
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">Thông tin sự kiện</h2>

        <div>
          <label className="block text-xs font-bold tracking-wider text-slate-700 uppercase dark:text-slate-300">
            Tên sự kiện <span className="text-red-500">*</span>
          </label>
          <Input
            name="title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="AI Summit 2026 • Workshop Deep Learning..."
            required
            maxLength={255}
            className="mt-2"
          />
        </div>

        <div>
          <label className="block text-xs font-bold tracking-wider text-slate-700 uppercase dark:text-slate-300">
            Tóm tắt ngắn (Summary)
          </label>
          <Textarea
            name="summary"
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Tóm tắt ngắn về sự kiện hiển thị ở trang chủ..."
            rows={2}
            className="mt-2"
          />
        </div>

        <div>
          <label className="block text-xs font-bold tracking-wider text-slate-700 uppercase dark:text-slate-300">
            Mô tả chi tiết
          </label>
          <Textarea
            name="description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Lịch trình chi tiết, diễn giả, nội dung chương trình..."
            rows={4}
            className="mt-2"
          />
        </div>

        {/* Image Upload */}
        <div>
          <label className="block text-xs font-bold tracking-wider text-slate-700 uppercase dark:text-slate-300">
            Ảnh sự kiện
          </label>
          <div className="mt-2 flex flex-col gap-3 sm:flex-row">
            <Input
              name="imgUrl"
              type="url"
              value={imgUrl}
              onChange={(e) => setImgUrl(e.target.value)}
              placeholder="https://..."
              className="flex-1 font-mono text-xs"
            />
            <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold shadow-sm hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:hover:bg-slate-900">
              {uploading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              <span>{uploading ? 'Đang tải lên...' : 'Upload ảnh'}</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleFileUpload}
                disabled={uploading}
                className="hidden"
              />
            </label>
          </div>
          {imgUrl && (
            <div className="relative mt-3 h-36 w-64 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800">
              <Image
                src={imgUrl}
                alt="Event preview"
                fill
                unoptimized
                className="h-full w-full object-cover"
              />
            </div>
          )}
        </div>

        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-bold tracking-wider text-slate-700 uppercase dark:text-slate-300">
              Thời gian diễn ra
            </label>
            <Input
              type="datetime-local"
              name="eventsDate"
              value={eventsDate}
              onChange={(e) => setEventsDate(e.target.value)}
              className="mt-2"
            />
          </div>

          <div>
            <label className="block text-xs font-bold tracking-wider text-slate-700 uppercase dark:text-slate-300">
              Địa điểm tổ chức
            </label>
            <Input
              name="location"
              value={location}
              maxLength={255}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Hội trường F, Đại học Bách Khoa..."
              className="mt-2"
            />
          </div>
        </div>

        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-bold tracking-wider text-slate-700 uppercase dark:text-slate-300">
              Link đăng ký tham gia (Form)
            </label>
            <Input
              name="registerLink"
              type="url"
              value={registerLink}
              onChange={(e) => setRegisterLink(e.target.value)}
              placeholder="https://forms.gle/..."
              className="mt-2"
            />
          </div>

          <div>
            <label className="block text-xs font-bold tracking-wider text-slate-700 uppercase dark:text-slate-300">
              Link bài viết Facebook
            </label>
            <Input
              name="facebookUrl"
              type="url"
              value={facebookUrl}
              onChange={(e) => setFacebookUrl(e.target.value)}
              placeholder="https://facebook.com/dutaiclub/posts/..."
              className="mt-2"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold tracking-wider text-slate-700 uppercase dark:text-slate-300">
            Tags (Phân cách bởi dấu phẩy)
          </label>
          <Input
            name="tags"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder="AI, Workshop, SinhVien, BKU"
            className="mt-2"
          />
        </div>
      </div>
    </form>
  )
}
