/**
 * Copy and routes for the unified AI Center (/ai) screen.
 * Kept out of `constants.ts` so the existing home AssistantSheet bundle does
 * not carry the whole AI Center copy.
 */
export const aiCenterRoutes = {
	home: '/home',
	diagnosis: '/diagnosis',
	screen: 'ai',
} as const;

export const aiCenterCopy = {
	title: 'Trợ lý NomoGreen',
	metaDescription: 'Hỏi đáp, khai báo hồ sơ vườn và ghi nhật ký chăm sóc bằng giọng nói hoặc chữ.',
	backLabel: 'Quay lại',
	historyLabel: 'Lịch sử hội thoại',
	newConversationLabel: 'Hội thoại mới',
	composerPlaceholder: 'Nhắn cho NomoGreen…',
	processing: 'Đang xử lý…',
	errorTitle: 'Chưa gửi được',
	retry: 'Thử lại',
	emptyTitle: 'Bắt đầu trò chuyện',
	emptyDescription:
		'Nói hoặc gõ việc cô muốn làm: khai báo hồ sơ vườn, ghi nhật ký chăm sóc hoặc hỏi kiến thức nông nghiệp.',
	starterTitle: 'Thử một câu:',
	starterQuestions: [
		{
			value: 'Hôm nay tôi trồng 1 luống cải ngọt diện tích 10 m2',
			label: 'Khai báo trồng 1 luống cải ngọt',
		},
		{ value: 'Sâu tơ trên cải ngọt xử lý thế nào?', label: 'Sâu tơ trên cải ngọt' },
		{
			value: 'Khai báo hồ sơ vườn: diện tích 50 m2, đất thịt, nguồn nước giếng khoan',
			label: 'Khai báo hồ sơ vườn',
		},
	],
	mic: {
		startLabel: 'Nói bằng giọng nói',
		stopLabel: 'Dừng ghi âm và gửi',
		recording: 'Đang nghe cô nói…',
		recordingHint: 'Bấm nút mic hoặc nút Dừng để gửi câu nói.',
		transcribing: 'Đang chuyển lời…',
		requesting: 'Đang mở mic…',
		errorTitle: 'Chưa nhập được bằng giọng nói',
	},
	clarify: {
		title: 'Trợ lý cần hỏi thêm',
		hint: 'Chọn một gợi ý hoặc gõ câu trả lời:',
	},
	blocked: {
		title: 'Không thể thực hiện',
		fallback: 'Yêu cầu này chưa được hỗ trợ nên trợ lý không trả lời và chưa lưu gì.',
		reasonCode: (code: string) => `Mã lý do: ${code}`,
		reasons: {
			PRESCRIPTION_NOT_ALLOWED: 'Không hỗ trợ kê liều, phác đồ hoặc hướng dẫn dùng thuốc/hóa chất.',
			SAFETY_VERDICT_C: 'Kết quả kiểm tra an toàn không cho phép thực hiện hành động này.',
			SAFETY_DECISION_UNAVAILABLE: 'Chưa có đủ dữ liệu an toàn đã duyệt để kết luận.',
			SAFETY_DATA_INCOMPLETE: 'Còn thiếu dữ liệu an toàn bắt buộc để kết luận.',
			CAPTURE_SESSION_DISCARDED: 'Phiên nhập liệu đã bị hủy hoặc hết hạn nên chưa lưu gì.',
			POLICY_REFUSED: 'Câu hỏi này thuộc phạm vi trợ lý không được trả lời.',
			FARM_PROFILE_UNAVAILABLE: 'Chưa hỗ trợ khai báo/cập nhật hồ sơ vườn qua trợ lý.',
		} as Record<string, string>,
	},
	offline: {
		title: 'Đang offline',
		description: 'Cần mạng để trò chuyện và xác nhận lưu. Bản nháp chưa xác nhận sẽ không tự lưu.',
	},
	proposal: {
		contextLabel: 'Đề xuất từ trợ lý',
		unsaved: 'Chưa lưu',
		unsavedHint: 'Bản nháp chưa được lưu vào cơ sở dữ liệu cho tới khi cô xác nhận.',
		saved: 'Đã lưu',
		savedHint: 'Dữ liệu đã được lưu sau khi cô xác nhận.',
		cancelled: 'Đã hủy',
		cancelledHint: 'Bản nháp đã hủy và chưa lưu vào cơ sở dữ liệu.',
		loading: 'Đang tải bản nháp…',
		loadErrorTitle: 'Chưa tải được bản nháp',
		retry: 'Thử lại',
		voiceEditTitle: 'Nói để sửa',
		voiceEditContext: (field: string) => `Đang sửa: ${field}`,
	},
	history: {
		title: 'Lịch sử hội thoại',
		subtitle: 'Các hội thoại đã lưu trên máy chủ',
		emptyTitle: 'Chưa có hội thoại',
		emptyDescription: 'Hội thoại đầu tiên của cô sẽ xuất hiện tại đây.',
		loadError: 'Không tải được lịch sử hội thoại.',
		detailError: 'Không tải được hội thoại.',
		conversationFallbackTitle: 'Hội thoại',
		activeLabel: 'Đang mở',
		closedLabel: 'Đã đóng',
		closeLabel: 'Đóng',
		loading: 'Đang tải hội thoại…',
	},
	readAloudErrorTitle: 'Chưa đọc được câu trả lời',
	feedbackError: 'Chưa gửi được phản hồi.',
	cameraLabel: 'Chụp ảnh chẩn đoán',
} as const;
