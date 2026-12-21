import type { ApiErrorBody } from './types';

/** Error codes raised by the backend (`{ code, message }` envelope). */
const CODE_MESSAGES: Record<string, string> = {
	NETWORK_ERROR: 'Không thể kết nối máy chủ. Vui lòng kiểm tra mạng và thử lại.',
	INVALID_CREDENTIALS: 'Số điện thoại/email hoặc mật khẩu không đúng.',
	INVALID_LOGIN_IDENTIFIER: 'Số điện thoại hoặc email không hợp lệ.',
	WEAK_PASSWORD: 'Mật khẩu cần ít nhất 8 ký tự.',
	LOGIN_IDENTIFIER_TAKEN: 'Số điện thoại hoặc email này đã được đăng ký.',
	INVALID_DISPLAY_NAME: 'Tên hiển thị không được rỗng.',
	INVALID_LOCATION: 'Mã tỉnh/xã không hợp lệ.',
	VALIDATION_FAILED: 'Dữ liệu gửi lên không hợp lệ.',
	INVALID_REFRESH_TOKEN: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
	ACCOUNT_UNAVAILABLE: 'Tài khoản không còn hoạt động.',
	UNAUTHENTICATED: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
	INVALID_TEXT_SCALE: 'Mức chữ chỉ hỗ trợ thường hoặc lớn.',
	HOUSEHOLD_NOT_FOUND: 'Không tìm thấy hộ gia đình.',
	DRAFT_VERSION_CONFLICT: 'Bản nháp đã thay đổi. Vui lòng xem lại trước khi lưu.',
	SESSION_EXPIRED: 'Phiên nhập liệu đã hết hạn. Vui lòng bắt đầu lại.',
	SESSION_CLOSED: 'Phiên nhập liệu đã kết thúc.',
	SESSION_COMMITTING: 'Phiên đang được lưu.',
	IDEMPOTENCY_KEY_REUSED: 'Idempotency key đã được dùng cho phiên khác.',
	QUESTION_REQUIRED: 'Câu hỏi không được để trống.',
	CONVERSATION_NOT_FOUND: 'Không tìm thấy cuộc trò chuyện.',
	CONVERSATION_CLOSED: 'Cuộc trò chuyện đã đóng.',
	ANSWER_NOT_FOUND: 'Không tìm thấy câu trả lời.',
	SPEECH_TTS_TEXT_REQUIRED: 'Không có nội dung để đọc.',
	SPEECH_TTS_TEXT_TOO_LONG: 'Nội dung cần đọc quá dài.',
	SPEECH_TTS_VOICE_INVALID: 'Giọng đọc không hợp lệ.',
	SPEECH_TTS_SPEED_INVALID: 'Tốc độ đọc không hợp lệ.',
	AI_TTS_EMPTY: 'Không có nội dung để đọc.',
	WEATHER_UNAVAILABLE: 'Chưa cập nhật được thời tiết cho địa bàn này.',
	WEATHER_PROVIDER_UNAVAILABLE: 'Dịch vụ thời tiết tạm thời không khả dụng.',
	LOCATION_COORDINATES_UNAVAILABLE: 'Chưa có tọa độ cho địa bàn này.',
	NEWS_NOT_FOUND: 'Không tìm thấy bài viết.',
	NOTIFICATION_NOT_FOUND: 'Không tìm thấy thông báo.',
	MEDIA_FILE_REQUIRED: 'Chưa chọn ảnh để tải lên.',
	MEDIA_EMPTY: 'Ảnh tải lên đang rỗng.',
	MEDIA_TOO_LARGE: 'Ảnh vượt quá dung lượng cho phép.',
	MEDIA_UNSUPPORTED_IMAGE: 'Ảnh phải là JPEG, PNG hoặc WebP hợp lệ.',
	MEDIA_MIME_MISMATCH: 'Định dạng ảnh không khớp nội dung tệp.',
	MEDIA_NOT_FOUND: 'Không tìm thấy ảnh.',
	MEDIA_FORBIDDEN: 'Bạn không có quyền truy cập ảnh này.',
	MEDIA_EXPIRED: 'Ảnh đã hết hạn lưu trữ.',
	MEDIA_NOT_READY: 'Ảnh chưa sẵn sàng để sử dụng.',
	DIAGNOSIS_CASE_NOT_FOUND: 'Không tìm thấy ca chẩn đoán.',
	DIAGNOSIS_ANALYSIS_FAILED: 'Chưa phân tích được ảnh. Bạn thử lại sau nhé.',
	PROFILE_VERSION_CONFLICT:
		'Hồ sơ đã được cập nhật ở nơi khác. Vui lòng tải lại dữ liệu trước khi sửa tiếp.',
	FARM_NOT_FOUND: 'Không tìm thấy hồ sơ vườn.',
	FARM_PROFILE_ALREADY_EXISTS: 'Hộ đã có hồ sơ vườn.',
	FARM_LOCATION_REQUIRED: 'Hồ sơ đang hoạt động cần đủ tỉnh và xã.',
	FARM_NAME_REQUIRED: 'Tên vườn không được để trống.',
	PRODUCTION_UNIT_NOT_FOUND: 'Không tìm thấy đơn vị sản xuất thuộc hộ.',
	SITE_NOT_FOUND: 'Không tìm thấy khu vực thuộc hộ.',
};

export class ApiError extends Error {
	readonly code: string;
	readonly status: number;
	readonly details?: unknown;

	constructor(code: string, message: string, status: number, details?: unknown) {
		super(message);
		this.name = 'ApiError';
		this.code = code;
		this.status = status;
		this.details = details;
	}
}

function uiMessageFor(code: string | undefined, backendMessage: unknown): string {
	if (code && CODE_MESSAGES[code]) return CODE_MESSAGES[code];
	if (Array.isArray(backendMessage)) {
		const joined = backendMessage
			.filter((item): item is string => typeof item === 'string')
			.join(' ');
		if (joined) return joined;
	}
	if (typeof backendMessage === 'string' && backendMessage.trim()) return backendMessage;
	return CODE_MESSAGES.VALIDATION_FAILED;
}

/** Build an ApiError from the parsed backend envelope `{ code, message }`. */
export function apiErrorFromBody(body: unknown, status: number): ApiError {
	if (body && typeof body === 'object') {
		const envelope = body as Partial<ApiErrorBody>;
		const code = typeof envelope.code === 'string' ? envelope.code : `HTTP_${status}`;
		return new ApiError(
			code,
			uiMessageFor(envelope.code, envelope.message),
			typeof envelope.statusCode === 'number' ? envelope.statusCode : status,
			envelope.details,
		);
	}
	return new ApiError(`HTTP_${status}`, uiMessageFor(undefined, undefined), status);
}

/** Normalize any thrown value into an ApiError ready for UI display. */
export function toApiError(error: unknown): ApiError {
	if (error instanceof ApiError) return error;
	if (error instanceof TypeError) {
		return new ApiError('NETWORK_ERROR', uiMessageFor('NETWORK_ERROR', undefined), 0);
	}
	if (error instanceof Error) {
		return new ApiError('UNKNOWN_ERROR', error.message || uiMessageFor(undefined, undefined), 0);
	}
	return new ApiError('UNKNOWN_ERROR', uiMessageFor(undefined, undefined), 0);
}

/** Message to render in UI for an unknown thrown value. */
export function apiErrorMessage(error: unknown): string {
	return toApiError(error).message;
}
