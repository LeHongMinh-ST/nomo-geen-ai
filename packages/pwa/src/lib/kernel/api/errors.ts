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
	SESSION_EXPIRED: 'Bản nháp đã hết hạn. Bạn bắt đầu lại nhé.',
	SESSION_CLOSED: 'Bản nháp này đã kết thúc.',
	SESSION_COMMITTING: 'Bản nháp đang được lưu.',
	IDEMPOTENCY_KEY_REUSED: 'Yêu cầu này đã được xử lý ở phiên khác. Bạn thử lại nhé.',
	CAPTURE_SESSION_NOT_FOUND: 'Không tìm thấy bản nháp này. Bạn tải lại rồi thử lại nhé.',
	INVALID_CAPTURE_STATE: 'Bản nháp không còn ở trạng thái chờ lưu. Bạn tải lại nhé.',
	CARE_TASK_NOT_COMPLETABLE: 'Việc chăm sóc vừa thay đổi. Bạn tải lại rồi thử lại nhé.',
	CARE_TASK_UNIT_MISMATCH: 'Việc chăm sóc không khớp với nơi trồng, nuôi đã chọn.',
	SAFETY_DATA_REQUIRED:
		'Thiếu thông tin an toàn bắt buộc hoặc sản phẩm chưa được duyệt nên chưa ghi nhận bón/phun.',
	QUESTION_REQUIRED: 'Câu hỏi không được để trống.',
	CONVERSATION_NOT_FOUND: 'Không tìm thấy cuộc trò chuyện.',
	CONVERSATION_CLOSED: 'Cuộc trò chuyện đã đóng.',
	ANSWER_NOT_FOUND: 'Không tìm thấy câu trả lời.',
	SPEECH_TTS_TEXT_REQUIRED: 'Không có nội dung để đọc.',
	SPEECH_TTS_TEXT_TOO_LONG: 'Nội dung cần đọc quá dài.',
	SPEECH_TTS_VOICE_INVALID: 'Giọng đọc không hợp lệ.',
	SPEECH_TTS_SPEED_INVALID: 'Tốc độ đọc không hợp lệ.',
	AI_TTS_EMPTY: 'Không có nội dung để đọc.',
	AI_DAILY_LIMIT: 'Hôm nay bạn đã dùng trợ lý rất nhiều. Vui lòng thử lại sau.',
	AUDIO_TOO_LARGE: 'Tệp âm thanh tối đa 2 MB.',
	PLAN_NOT_FOUND: 'Không tìm thấy gói.',
	PLAN_NOT_FOR_SALE: 'Gói này không còn được bán.',
	PLAN_CODE_TAKEN: 'Mã gói đã tồn tại.',
	FREE_PLAN_LOCKED: 'Không thể đổi giá hoặc trạng thái của gói miễn phí.',
	INVALID_MONTHS: 'Số tháng phải từ 1 đến 12.',
	SUBSCRIPTION_CHANGED: 'Yêu cầu vừa được thay đổi. Vui lòng kiểm tra lại.',
	SUBSCRIPTION_NOT_PENDING: 'Yêu cầu này đã được xử lý.',
	SUBSCRIPTION_NOT_ACTIVE: 'Thuê bao không còn đang dùng.',
	HOUSEHOLD_HAS_PENDING: 'Người dùng đang có yêu cầu chờ duyệt.',
	INVALID_START_DATE: 'Ngày bắt đầu không hợp lệ.',
	SUBSCRIPTION_OVERLAP: 'Thời hạn thuê bao mới bị trùng với thuê bao hiện có.',
	NO_ACTIVE_SUBSCRIPTION: 'Người dùng chưa có thuê bao đang dùng để mua thêm.',
	EXTEND_PLAN_MISMATCH: 'Chỉ có thể mua thêm cho gói đang dùng.',
	NOTE_REQUIRED: 'Cần ghi rõ lý do.',
	LOGIN_RATE_LIMITED: 'Bạn thử đăng nhập quá nhanh. Vui lòng thử lại sau ít phút.',
	INVALID_CREDENTIALS_ADMIN: 'Email hoặc mật khẩu không đúng.',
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
	FST_ERR_CTP_INVALID_MEDIA_TYPE: 'Định dạng tệp gửi lên không được hỗ trợ. Vui lòng thử lại.',
	MEDIA_NOT_FOUND: 'Không tìm thấy ảnh.',
	MEDIA_FORBIDDEN: 'Bạn không có quyền truy cập ảnh này.',
	MEDIA_EXPIRED: 'Ảnh đã hết hạn lưu trữ.',
	MEDIA_NOT_READY: 'Ảnh chưa sẵn sàng để sử dụng.',
	DIAGNOSIS_CASE_NOT_FOUND: 'Không tìm thấy ca chẩn đoán.',
	DIAGNOSIS_CANDIDATE_NOT_FOUND: 'Không tìm thấy ứng viên chẩn đoán trong ca này.',
	IDEMPOTENCY_KEY_CONFLICT: 'Yêu cầu đã thay đổi so với lần gửi trước. Vui lòng chụp ảnh mới.',
	UNIT_SITE_MISMATCH: 'Đơn vị sản xuất không thuộc nơi trồng, nuôi đã chọn.',
	MEDIA_SIGNATURE_EXPIRED: 'Liên kết ảnh đã hết hạn.',
	MEDIA_SIGNATURE_INVALID: 'Liên kết ảnh không hợp lệ.',
	DIAGNOSIS_ANALYSIS_FAILED: 'Chưa phân tích được ảnh. Bạn thử lại sau nhé.',
	PROFILE_VERSION_CONFLICT:
		'Hồ sơ đã được cập nhật ở nơi khác. Vui lòng tải lại dữ liệu trước khi sửa tiếp.',
	FARM_NOT_FOUND: 'Không tìm thấy hồ sơ vườn.',
	FARM_PROFILE_ALREADY_EXISTS: 'Hộ đã có hồ sơ vườn.',
	FARM_LOCATION_REQUIRED: 'Hồ sơ đang hoạt động cần đủ tỉnh và xã.',
	FARM_NAME_REQUIRED: 'Tên vườn không được để trống.',
	PRODUCTION_UNIT_NOT_FOUND: 'Không tìm thấy đơn vị sản xuất thuộc hộ.',
	SITE_NOT_FOUND: 'Không tìm thấy nơi trồng, nuôi này.',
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

function statusMessage(status: number): string {
	if (status === 400) return 'Yêu cầu không hợp lệ. Vui lòng kiểm tra lại thông tin.';
	if (status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
	if (status === 403) return 'Bạn không có quyền thực hiện thao tác này.';
	if (status === 404) return 'Không tìm thấy dữ liệu yêu cầu.';
	if (status === 409) return 'Dữ liệu đã thay đổi hoặc trùng yêu cầu. Vui lòng thử lại.';
	if (status === 415) return 'Định dạng dữ liệu gửi lên không được hỗ trợ.';
	if (status === 422) return 'Dữ liệu gửi lên chưa hợp lệ.';
	if (status === 429) return 'Bạn thao tác quá nhanh. Vui lòng thử lại sau.';
	if (status >= 500) return 'Máy chủ đang gặp sự cố. Vui lòng thử lại sau.';
	return 'Không xử lý được yêu cầu. Vui lòng thử lại.';
}

function uiMessageFor(code: string | undefined, backendMessage: unknown, status = 0): string {
	if (code && CODE_MESSAGES[code]) return CODE_MESSAGES[code];
	// A missing code is usually a framework/proxy error (e.g. "Cannot POST ...").
	// Never show its raw message to the user.
	if (!code) return status > 0 ? statusMessage(status) : CODE_MESSAGES.VALIDATION_FAILED;
	if (Array.isArray(backendMessage)) {
		const joined = backendMessage
			.filter((item): item is string => typeof item === 'string')
			.join(' ');
		if (joined) return joined;
	}
	// The server's catch-all for unexpected faults is English and says nothing useful.
	if (
		typeof backendMessage === 'string' &&
		backendMessage.trim() &&
		backendMessage !== 'Internal server error'
	) {
		return backendMessage;
	}
	if (status > 0) return statusMessage(status);
	return CODE_MESSAGES.VALIDATION_FAILED;
}

/** Build an ApiError from the parsed backend envelope `{ code, message }`. */
export function apiErrorFromBody(body: unknown, status: number): ApiError {
	if (body && typeof body === 'object') {
		const envelope = body as Partial<ApiErrorBody>;
		const code = typeof envelope.code === 'string' ? envelope.code : `HTTP_${status}`;
		const resolvedStatus = typeof envelope.statusCode === 'number' ? envelope.statusCode : status;
		return new ApiError(
			code,
			uiMessageFor(envelope.code, envelope.message, resolvedStatus),
			resolvedStatus,
			envelope.details,
		);
	}
	return new ApiError(`HTTP_${status}`, statusMessage(status), status);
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
