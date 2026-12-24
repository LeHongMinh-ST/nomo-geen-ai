/**
 * Copy and sample history for the AI assistant bottom sheet.
 * UI copy is Vietnamese; identifiers and comments stay English.
 */
export const assistantCopy = {
	title: 'Trợ lý NomoGreen',
	subtitle: 'Có cần giúp việc gì hôm nay?',
	closeLabel: 'Đóng trợ lý',
	recentTitle: 'Hỏi gần đây',
	historyLabel: 'Lịch sử',
	historyActionLabel: 'Xem lịch sử hỏi đáp',
	actions: [
		{ id: 'ask', label: 'Hỏi AI', icon: 'chat' },
		{ id: 'diagnose', label: 'Chụp\nchẩn đoán', icon: 'camera' },
	],
	recent: [
		{
			id: 'chicken-droppings',
			question: 'Gà đi phân lẫn màu là bệnh gì?',
			timeLabel: 'Hôm nay',
		},
		{
			id: 'cabbage-harvest',
			question: 'Rau cải ngọt luống 2 đã ăn được chưa?',
			timeLabel: 'Hôm qua',
		},
		{
			id: 'tomato-yellow-edge',
			question: 'Lá cà chua vàng mép là bệnh gì?',
			timeLabel: '12/12',
		},
	],
} as const;

export const advisoryCopy = {
	webDisclaimer:
		'Thông tin tra cứu trên mạng, chưa được NomoGreen kiểm duyệt. Bạn nên hỏi thêm cán bộ khuyến nông hoặc thú y.',
	disclaimers: {
		GROUNDED:
			'Thông tin mang tính tham khảo, dựa trên nguồn đã kiểm duyệt và không thay thế tư vấn chuyên gia.',
		FALLBACK:
			'Chưa có thông tin chắc chắn để trả lời câu này. Bạn hỏi cán bộ khuyến nông hoặc thú y ở xã nhé.',
		ESCALATE:
			'Trợ lý không tự thực hiện thao tác ghi dữ liệu. Hãy dùng luồng nhập liệu có xác nhận hoặc hỏi chuyên gia.',
		REFUSED:
			'Câu hỏi về liều thuốc, phun thuốc, bón phân hoặc vắc-xin cần được kiểm tra an toàn bởi chuyên gia; trợ lý không đưa liều dùng.',
	},
	feedback: {
		useful: 'Hữu ích',
		notUseful: 'Không đúng',
		sentUseful: 'Đã ghi nhận phản hồi: Hữu ích',
		sentNotUseful: 'Đã ghi nhận phản hồi: Không đúng',
		error: 'Chưa gửi được phản hồi. Vui lòng thử lại.',
	},
	readAloud: {
		errorTitle: 'Chưa đọc được câu trả lời',
	},
	viewPlans: 'Xem gói',
	history: {
		title: 'Lịch sử hỏi đáp',
		subtitle: 'Các câu bạn đã hỏi NomoGreen',
		backLabel: 'Quay lại trợ lý',
		backToHistory: 'Quay lại lịch sử',
		loadError: 'Không tải được lịch sử hỏi đáp.',
		retry: 'Thử lại',
		detailError: 'Không tải được hội thoại.',
		conversationFallbackTitle: 'Hội thoại',
		activeLabel: 'Đang mở',
		closedLabel: 'Đã đóng',
		closeConversation: 'Đóng hội thoại',
		closingConversation: 'Đang đóng…',
		closeError: 'Chưa đóng được hội thoại.',
		emptyTitle: 'Chưa có lịch sử hỏi đáp',
		emptyDescription: 'Những câu bạn hỏi Trợ lý AI sẽ được lưu tại đây.',
		chunkLabel: 'Mã đoạn',
	},
} as const;
