/**
 * Copy and data for the home dashboard (MVP mock Page 2).
 * UI copy is Vietnamese; identifiers and comments stay English.
 */
export const homeRoutes = {
	voice: '/voice',
	setup: '/setup',
	designSystem: '/design-system',
} as const;

export const homeCopy = {
	title: 'Trang chủ — NomoGreen AI',
	metaDescription:
		'Thời tiết, hỏi đáp nhanh và tin tức nhà nông. NomoGreen đồng hành cùng cô trong việc trồng trọt, chăn nuôi.',
	greeting: 'Chào buổi sáng,',
	userName: 'cô Lan',
	avatarInitial: 'L',
	location: 'Đông Anh, Hà Nội',
	notificationsLabel: 'Thông báo, 1 tin mới',
	notificationsBadge: '1',
	askPrompt: 'Hỏi đáp: cây, con bị gì…',
	cameraLabel: 'Chụp ảnh để hỏi',
	voiceLabel: 'Hỏi bằng giọng nói',
	voicePrompt: '',
	weatherTitle: 'Thời tiết hôm nay',
	weatherDetail: 'Chi tiết',
	weatherTemp: '28°C',
	weatherSummary: 'Nắng nhẹ · Độ ẩm 75%',
	weatherForecast: [
		{ day: 'Chiều nay', temp: '29°', note: 'Không mưa', kind: 'sun' },
		{ day: 'Ngày mai', temp: '24°', note: 'Mưa 80%', kind: 'rain' },
		{ day: 'Thứ Sáu', temp: '21°', note: 'Rét nhẹ', kind: 'cold' },
	] as const,
	weatherAlertBold: 'Mưa lớn chiều mai (80%).',
	weatherAlertRest: 'Hoãn phun thuốc luống cải, khơi rãnh thoát nước quanh ao cá.',
	weatherAlertAction: 'Xem chi tiết',
	weatherQuestion: 'Thời tiết hôm nay thế nào?',
	alertQuestion: 'Mưa lớn chiều mai có nên phun thuốc không?',
	scanTitle: 'Quét sâu bệnh',
	scanHistory: 'Lịch sử',
	scanDescription: 'Chụp ảnh cây trồng, vật nuôi bị bệnh. NomoGreen cho biết bị gì và cách xử lý.',
	scanCamera: 'Chụp ảnh',
	scanVoice: 'Hỏi bằng giọng nói',
	askTitle: 'Hỏi đáp',
	askOther: 'Hỏi câu khác',
	askSubtitle: 'Bà con hay hỏi:',
	suggestedQuestions: [
		{ id: 'tomato-yellow', question: 'Lá cà chua bị vàng là sao?' },
		{ id: 'chicken-white-droppings', question: 'Gà ủ rũ, đi phân trắng?' },
		{ id: 'spray-today', question: 'Phun thuốc hôm nay được không?' },
	] as const,
	newsTitle: 'Tin tức nhà nông',
	newsAll: 'Tất cả',
	newsFilters: [
		{ value: 'all', label: 'Mới nhất' },
		{ value: 'price', label: 'Giá cả' },
		{ value: 'technique', label: 'Kỹ thuật' },
		{ value: 'weather', label: 'Thời tiết' },
	] as const,
	news: [
		{
			id: 'cabbage-price',
			category: 'price',
			categoryLabel: 'Giá cả',
			timeLabel: '2 giờ trước',
			title: 'Giá bắp cải chợ Đông Anh tăng trước Tết',
			description: 'Bắp cải 12.000 đ/kg, tăng 2.000 đ so với tuần trước.',
			imageLabel: 'Ảnh chợ rau',
			imageClass: 'bg-[#DDEBD3]',
		},
		{
			id: 'cold-wave',
			category: 'weather',
			categoryLabel: 'Thời tiết',
			timeLabel: 'Hôm nay',
			title: 'Rét đậm từ 18/12: giữ ấm rau và gà',
			description: 'Phủ bạt luống rau, che kín chuồng gà ban đêm.',
			imageLabel: 'Ảnh luống rau phủ bạt',
			imageClass: 'bg-[#DCEAF5]',
		},
		{
			id: 'cabbage-worm',
			category: 'technique',
			categoryLabel: 'Kỹ thuật',
			timeLabel: 'Hôm qua',
			title: 'Phòng sâu tơ trên rau cải mùa đông',
			description: 'Ưu tiên bắt tay, bẫy dính vàng, chế phẩm Bt.',
			imageLabel: 'Ảnh lá cải bị sâu',
			imageClass: 'bg-[#EFE3D3]',
		},
	] as const,
	installApp: 'Cài ứng dụng',
	iosInstallHint: 'Trên iPhone: chọn Chia sẻ → “Thêm vào MH chính”.',
	toasts: {
		notification: '1 tin mới: Mưa lớn chiều mai (80%). Hoãn phun thuốc nhé cô.',
		cameraPending: 'Chụp ảnh sẽ sớm hoạt động. Cô hỏi bằng giọng nói ngay được nhé.',
		historyEmpty: 'Chưa có lịch sử hỏi đáp.',
		newsPending: 'Bài viết đang được cập nhật.',
		newsAllPending: 'Chưa có thêm tin tức mới.',
	},
} as const;

export type NewsCategory = (typeof homeCopy.news)[number]['category'];
