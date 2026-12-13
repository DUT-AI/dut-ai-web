import type { ErrorCategory } from './types'

/**
 * Canonical Vietnamese user-facing copy.
 *
 * Rules:
 * - Polite, natural Vietnamese tone.
 * - No technical terms, infrastructure names, stack traces or error/reference codes.
 * - Every message must be safe to render verbatim on screen.
 */
export const ERROR_MESSAGES: Record<ErrorCategory, string> = {
  VALIDATION_ERROR: 'Thông tin bạn nhập chưa hợp lệ. Vui lòng kiểm tra lại và thử lại.',
  AUTH_EXPIRED: 'Phiên đăng nhập của bạn đã hết hạn. Vui lòng đăng nhập lại để tiếp tục.',
  FORBIDDEN: 'Bạn không có quyền thực hiện thao tác này.',
  NOT_FOUND: 'Không tìm thấy nội dung bạn đang tìm. Vui lòng quay lại và thử lại.',
  SERVICE_UNAVAILABLE: 'Không thể kết nối tới dịch vụ lúc này. Vui lòng thử lại sau ít phút.',
  INTERNAL_ERROR: 'Hệ thống đang gặp sự cố tạm thời. Vui lòng thử lại sau ít phút.',
}

/**
 * Extra copy for specific surfaces that need a little more context while staying
 * category-compatible (still zero technical details).
 */
export const ERROR_COPY = {
  connection: 'Không thể kết nối tới máy chủ. Vui lòng kiểm tra kết nối mạng và thử lại.',
  authUnavailable: 'Không thể kết nối tới máy chủ xác thực lúc này. Vui lòng thử lại sau ít phút.',
  memberDirectoryUnavailable:
    'Không thể tải danh sách thành viên lúc này. Vui lòng thử lại sau ít phút.',
  uploadUnavailable: 'Không thể tải tệp lên lúc này. Vui lòng thử lại sau ít phút.',
  importUnavailable: 'Không thể xử lý tệp lúc này. Vui lòng thử lại sau ít phút.',
  invalidFile: 'Tệp bạn chọn chưa hợp lệ. Vui lòng kiểm tra lại định dạng và dung lượng.',
  invalidData: 'Thông tin bạn nhập chưa hợp lệ. Vui lòng kiểm tra lại và thử lại.',
  notFound: 'Không tìm thấy nội dung bạn đang tìm. Vui lòng quay lại và thử lại.',
  forbidden: 'Bạn không có quyền thực hiện thao tác này.',
  reauthRequired: 'Phiên đăng nhập của bạn đã hết hạn. Vui lòng đăng nhập lại để tiếp tục.',
  pageErrorTitle: 'Đã có lỗi xảy ra',
  pageErrorDescription:
    'Rất tiếc, trang này tạm thời chưa hiển thị được. Vui lòng thử lại hoặc quay về trang chủ.',
} as const

export const ACTION_LABELS = {
  retry: 'Thử lại',
  home: 'Về trang chủ',
  reauth: 'Đăng nhập lại',
} as const

export const RETRYABLE_CATEGORIES: ReadonlySet<ErrorCategory> = new Set<ErrorCategory>([
  'SERVICE_UNAVAILABLE',
  'INTERNAL_ERROR',
])

export const REAUTH_CATEGORIES: ReadonlySet<ErrorCategory> = new Set<ErrorCategory>([
  'AUTH_EXPIRED',
])

/** Stable toast IDs prevent duplicate popups when several requests fail at once. */
export function toastIdForCategory(category: ErrorCategory): string {
  return `error-${category.toLowerCase().replace(/_/g, '-')}`
}
