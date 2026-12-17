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
		{ id: 'ask', label: 'Hỏi AI', icon: 'chat', tone: 'green' },
		{ id: 'diagnose', label: 'Chụp\nchẩn đoán', icon: 'camera', tone: 'blue' },
		// Temporarily hidden while only photo capture and asking are in scope.
		{
			id: 'label',
			label: 'Đọc nhãn\nvật tư',
			icon: 'vat-tu',
			tone: 'orange',
			temporarilyHidden: true,
		},
		{
			id: 'check',
			label: 'Kiểm tra trước\nkhi dùng thuốc',
			icon: 'an-toan',
			tone: 'red',
			temporarilyHidden: true,
		},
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
