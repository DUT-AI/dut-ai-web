const IMAGE_EXTENSIONS = /\.(jpe?g|png|gif|webp|avif|svg|ico|bmp)$/i
const ARCHIVE_FOLDERS = new Set([
  'resumes',
  'homeworks',
  'homework-submissions',
  'duties',
  'meetings',
  'tts',
])

export function isValidStorageKey(key: string): boolean {
  return (
    key.length > 0 &&
    !/[\\\x00-\x1f\x7f]/.test(key) &&
    key.split('/').every((part) => part !== '' && part !== '.' && part !== '..')
  )
}

export function toStorageKey(key: string, contentType = ''): string {
  if (!isValidStorageKey(key)) throw new Error('Invalid object key')
  const folder = key.split('/')[0]
  if (folder === 'ssd' || folder === 'hdd') return key
  const image = contentType.startsWith('image/') || IMAGE_EXTENSIONS.test(key)
  return `${image && !ARCHIVE_FOLDERS.has(folder) ? 'ssd' : 'hdd'}/${key}`
}

export function storageObjectUrl(key: string): string {
  const base = (process.env.MINIO_PROXY_URL || '/api/storage').replace(/\/$/, '')
  const encoded = key
    .split('/')
    .map((part) =>
      encodeURIComponent(part).replace(
        /[!'()*]/g,
        (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`
      )
    )
    .join('/')
  return `${base}/${encoded}`
}

export function isStorageObjectUrl(value: string): boolean {
  const base = storageObjectUrl('')
  if (!value.startsWith(base) || /[?#]/.test(value)) return false
  try {
    const key = value.slice(base.length).split('/').map(decodeURIComponent).join('/')
    return /^(ssd|hdd)\//.test(key) && isValidStorageKey(key)
  } catch {
    return false
  }
}
