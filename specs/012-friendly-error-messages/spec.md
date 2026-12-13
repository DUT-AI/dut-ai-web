# Feature Specification: Friendly User-Facing Error Messages

**Feature Branch**: `012-friendly-error-messages`

**Created**: 2026-12-13

**Status**: Draft

**Input**: User description: "Hiện tại tôi thấy tất cả mọi thứ lỗi ở backend (ở web fullstack) đều trả hết về cụ thể ở frontend, tôi muốn có 1 thông báo thân thiện với người dùng"

## Clarifications

### Session 2026-12-13

- Q: Khi backend trả về lỗi, hệ thống nên xử lý mức độ chi tiết của thông báo trên giao diện như thế nào cho người dùng công khai và người dùng quản trị? → A: Giữ hướng dẫn tiếng Việt cụ thể cho lỗi nhập liệu/quyền/phiên đăng nhập; ẩn toàn bộ lỗi kỹ thuật thành thông báo thân thiện chung (áp dụng cho cả trang công khai và `/admin`).
- Q: Khi xảy ra lỗi hệ thống bất ngờ, thông báo trên màn hình có nên hiển thị kèm một mã tham chiếu ngắn để người dùng gửi cho quản trị viên khi cần hỗ trợ hay không? → A: Chỉ hiển thị câu thông báo tiếng Việt thân thiện, không hiển thị bất kỳ mã tham chiếu nào trên giao diện người dùng (chỉ ghi log nội bộ).
- Q: Khi người dùng đang nhập liệu hoặc chỉnh sửa nội dung mà phiên đăng nhập bị hết hạn đúng lúc bấm lưu, hệ thống nên xử lý thế nào trên giao diện? → A: Giữ nguyên dữ liệu đang nhập trên trang, hiển thị thông báo phiên đăng nhập hết hạn kèm nút/liên kết để đăng nhập lại.
- Q: Phạm vi chuẩn hóa thông báo lỗi thân thiện có bao gồm luôn các lỗi kết nối/timeout từ dịch vụ bên ngoài (như SSO, quản lý thành viên, lưu trữ file) hay chỉ áp dụng cho backend nội bộ? → A: Bao gồm cả backend nội bộ lẫn toàn bộ dịch vụ bên ngoài (SSO, quản lý thành viên, lưu trữ file) để mọi điểm chạm người dùng đều nhất quán.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Standardized Friendly Messages for System Errors (Priority: P1) 🎯 MVP

As a visitor or member using the website (public pages or management portal), when an unexpected system or server error occurs during any action, I want to see a clear, polite, user-friendly message in Vietnamese instead of raw technical error details, so that I understand the action could not be completed without feeling confused or alarmed by technical jargon.

**Why this priority**: Directly addresses the user's primary concern that raw backend error details are currently exposed to end users, improving both user trust and system security by hiding internal failure details.

**Independent Test**: Trigger an unexpected failure on any server-backed action (such as loading a page or submitting a form while backend storage or an internal service fails) and verify that the user sees only a friendly, plain-language Vietnamese message with zero technical stack traces, internal service names, or raw system error strings.

**Acceptance Scenarios**:

1. **Given** a user is viewing any page or performing an action on the website, **When** an unexpected backend processing or storage error occurs, **Then** the user is shown a polite, standardized Vietnamese message (e.g., informing them the system encountered a temporary issue and inviting them to try again later) without any raw exception text or internal details.
2. **Given** a user submits a form or triggers an update in the management portal, **When** the server fails unexpectedly or returns an unstructured error, **Then** the interface displays a concise, friendly error notice in Vietnamese instead of raw server error output.
3. **Given** an external service or internal data source fails to respond within an acceptable waiting period, **When** the user waits for the result, **Then** the user receives a friendly timeout/unavailability notice with an option to retry.

---

### User Story 2 - Clear Guidance for User-Correctable & Access Errors (Priority: P2)

As a user interacting with forms, uploads, or restricted features, when an action fails because of invalid input, unsupported files, missing permissions, or an expired session, I want to receive a helpful, non-technical Vietnamese explanation telling me what needs to be corrected or done next, so that I can resolve the issue myself.

**Why this priority**: Replacing *every* error with a single generic message would prevent users from knowing when they made a fixable mistake (such as uploading an oversized file or needing to sign in again). Distinguishing user-correctable situations from internal system failures preserves usability while still protecting backend internals.

**Independent Test**: Attempt common invalid actions (submitting invalid input, uploading an unsupported file, accessing a restricted page without permission, or acting with an expired session) and verify each displays an accurate, friendly Vietnamese guidance message without exposing internal validation library or server traces.

**Acceptance Scenarios**:

1. **Given** a user submits invalid data or an unsupported/oversized file, **When** the backend rejects the request due to input rules, **Then** the user sees a clear, friendly Vietnamese explanation of the rule they need to satisfy (without raw technical field paths or system tracebacks).
2. **Given** a user's login session expires while submitting or saving content, **When** they attempt the action, **Then** all unsaved form inputs remain preserved on the current page and they receive a polite Vietnamese prompt with an action button/link to sign in again (or a clear access-denied notice if they lack permission), rather than a cryptic token error or abrupt redirect that discards their draft.
3. **Given** a user requests a specific post, project, event, or member profile that no longer exists, **When** the page or detail view loads, **Then** they see a friendly "not found" message with a link back to browse available content.

---

### User Story 3 - Internal Diagnostics Preserved Without UI Clutter (Priority: P3)

As a site administrator or developer troubleshooting an issue, I want full technical error details to remain recorded in private server diagnostics while the user interface displays only clean Vietnamese notices with no reference codes or technical IDs, so that debugging remains effective without adding technical clutter to the user experience.

**Why this priority**: Hiding raw errors and reference codes from the screen must not blind the engineering team when diagnosing production incidents; full context must still be captured internally.

**Independent Test**: Simulate an unexpected backend failure, verify that the user-facing screen displays only the friendly Vietnamese message with zero error codes or reference IDs, and verify that the full underlying error details (including action/context and timestamp) are recorded in private server diagnostics.

**Acceptance Scenarios**:

1. **Given** an unexpected backend error occurs, **When** the friendly fallback message is presented to the user, **Then** only plain Vietnamese guidance is shown on screen with no reference codes, error codes, or technical identifiers.
2. **Given** the same unexpected error event, **When** an authorized operator inspects internal server diagnostics, **Then** the complete underlying error context (timestamp, affected action/endpoint, and technical cause) is recorded for troubleshooting.

---

### Edge Cases

- What happens when the backend returns an unexpected non-standard response format (such as plain text, an empty body, or a gateway error page instead of structured error information)? The system MUST still present the standardized friendly message instead of displaying raw markup or failing silently.
- What happens when a connection to an upstream service times out or fails completely before any response arrives? The user sees a friendly temporary unavailability message rather than a browser or runtime network error string.
- What happens when multiple background requests fail during a single page view? The interface SHOULD avoid flooding the user with duplicate error popups for the same underlying outage.
- What happens when a multi-item operation (such as importing multiple files or records) succeeds partially? The user receives a clear summary in friendly language stating what succeeded and which items need attention, without raw internal exceptions.
- What happens when an unexpected error occurs during initial page load versus an interactive button click? Initial page loads show a clean, recoverable full-section or full-page friendly error state with navigation/retry options, while interactive actions show inline or toast notifications without losing the user's unsaved form work.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST NOT display raw backend exception messages, stack traces, internal service addresses, database error details, or technical failure codes directly to end users anywhere in either the public site or the management portal (`/admin`). Both public visitors and authenticated admin/member users MUST receive the same level of technical error masking.
- **FR-002**: The system MUST map all unexpected internal backend, server, and external/upstream service errors (including central sign-in/SSO, member directory, and file storage) to a standardized, polite, user-friendly message in Vietnamese.
- **FR-003**: The system MUST classify backend failures into clear user-facing categories:
  - **Unexpected system/service failure**: Display a friendly temporary-issue message advising the user to try again later.
  - **Service unavailable / timeout**: Display a friendly message indicating the system or connected service is temporarily unreachable and offering a retry option.
  - **Authentication / session expired**: Keep the user on the current page with all unsaved inputs preserved, and display a friendly Vietnamese prompt with a button or link to sign in again.
  - **Permission denied**: Display a polite notice that the user does not have access to perform the action.
  - **Resource not found**: Display a friendly message indicating the requested content is unavailable or has been removed, with a path back to main navigation.
  - **User input / validation error**: Display a safe, human-readable Vietnamese explanation of what needs to be corrected.
- **FR-004**: Any message forwarded from backend validation or business rules MUST pass through a sanitization boundary so that only explicitly approved, user-safe messages are shown; any unrecognized or technical message MUST fall back to the standardized friendly message.
- **FR-005**: The system MUST present errors consistently across both initial page rendering failures and interactive action failures (such as form submissions, uploads, imports, and deletions), preserving user-entered form data whenever an interactive action fails (including session expiration).
- **FR-006**: When an unexpected system error occurs, the system MUST record full diagnostic details (timestamp, affected action/context, and technical cause, excluding sensitive credentials such as passwords or tokens) internally outside user view, and MUST NOT display any reference code, error code, or technical identifier on the user interface.
- **FR-007**: All user-facing error notices MUST use natural, consistent Vietnamese phrasing aligned with the website's tone.

### Key Entities

- **Error Category**: Represents the classification of a failure (e.g., validation issue, authentication required, access denied, not found, temporary unavailability, unexpected system error) determining which friendly message and recovery action the user sees.
- **User-Facing Error Notice**: The sanitized Vietnamese message and optional recovery action (retry, sign in, go back) presented to the end user, with zero technical or reference codes.
- **Diagnostic Error Record**: The private internal log entry containing the full technical cause, timestamp, and request/action context for troubleshooting.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of simulated unexpected backend failures (across public pages, authentication, content forms, uploads, and imports) display a friendly Vietnamese message with zero raw technical errors, stack traces, or internal system identifiers visible to the user.
- **SC-002**: 100% of tested user-correctable scenarios (invalid inputs, unsupported uploads, expired sessions, unauthorized actions, missing pages) provide clear, actionable Vietnamese guidance enabling users to understand the next step within 5 seconds of reading the message.
- **SC-003**: For 100% of unexpected system errors, authorized maintainers can locate the full technical failure details (including timestamp and affected action) in internal logs while 0% of end-user screens display any error code or reference identifier.
- **SC-004**: Users retain 100% of their unsaved form inputs when an interactive submission fails due to a backend error, allowing immediate retry without re-typing.

## Assumptions

- The primary language for all public and management portal user-facing messages on DUT-AI Web is Vietnamese.
- Both the public website and the authenticated member/admin management portal are included in the scope ("web fullstack"), covering both internal backend operations and connected external services (central authentication/SSO, member directory, and file/media storage).
- Existing intentional validation messages that are already written in user-friendly Vietnamese may be preserved when explicitly classified as safe user-facing messages, whereas raw English technical exceptions or unmapped backend errors must always be masked.
- Internal logging infrastructure (server console/container logs) remains the destination for full technical error details and is accessible only to authorized operators.
