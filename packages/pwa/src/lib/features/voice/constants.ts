/**
 * Copy and routes for the voice conversation screen (talk to log work / ask).
 * UI copy is Vietnamese; identifiers and comments stay English.
 */
export const voiceRoutes = {
	home: '/home',
	voice: '/voice',
} as const;

export const voiceLogCopy = {
	title: 'Nói với NomoGreen',
	metaDescription: 'Nói với NomoGreen để ghi nhật ký hoặc hỏi nhanh việc trồng trọt, chăn nuôi.',
	backLabel: 'Quay lại',
	listening: 'Đang nghe bạn nói…',
	listeningHint: 'Bạn cứ nói việc vừa làm, mình sẽ tạo bản nháp và xin xác nhận trước khi lưu.',
	stopHint: 'Bấm để dừng khi nói xong',
	stopLabel: 'Dừng ghi âm và gửi',
	processing: 'Đang hiểu bạn nói…',
	typeInstead: 'Gõ chữ thay vì nói',
	backToSpeak: 'Quay lại nói',
	typeLabel: 'Nhập điều bạn muốn nói',
	typePlaceholder: 'Ví dụ: Sáng nay tôi tưới nước cho luống cải ngọt',
	send: 'Gửi nội dung',
	confirmContext: 'Ghi nhật ký bằng giọng nói',
	clarifyContext: 'Ghi nhật ký bằng giọng nói',
	askAnother: 'Hỏi câu khác',
	goHome: 'Về trang chủ',
	readAloudErrorTitle: 'Chưa đọc được câu trả lời',
	answerUnavailable: 'Chưa có câu trả lời để gửi phản hồi.',
	lazyLoadErrorTitle: 'Chưa mở được màn nói chuyện',
	lazyLoadErrorDescription: 'Không tải được giao diện. Vui lòng kiểm tra mạng và thử lại.',
	lazyLoadRetry: 'Thử lại',
	recordAgain: 'Ghi tiếp',
	retry: 'Nói lại',
	captureErrorTitle: 'Chưa gửi được',
	micUnavailable: 'Không mở được mic. Bạn có thể gõ chữ thay vì nói.',
	blockedTitle: 'Chưa lưu — hành động ngoài phạm vi',
	blockedFallback:
		'Thao tác dùng thuốc, bón phân hoặc hóa chất chưa được hỗ trợ ở giai đoạn này nên mình không lưu.',
	savedTitle: 'Đã lưu vào nhật ký',
	savedBody: 'NomoGreen đã ghi việc này vào nhật ký của bạn.',
	sampleQuestion: 'Lá cà chua bị vàng là sao?',
	queue: {
		generic: 'Bản ghi chờ đồng bộ',
		confirm: 'Lưu bản nháp',
		voiceAudio: 'Ghi âm chờ xử lý',
		voiceNote: 'Ghi chú bằng giọng nói',
		chip: 'Lựa chọn chờ đồng bộ',
		text: 'Ghi chú bằng chữ',
		draftVersion: (version: number) => `Bản nháp v${version}`,
	},
} as const;
