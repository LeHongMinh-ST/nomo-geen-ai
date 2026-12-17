/**
 * Copy, routes and sample data for the expert Q&A / contact screen.
 * UI copy is Vietnamese; identifiers and comments stay English.
 */
export const expertRoutes = {
	home: '/home',
	expert: '/expert',
	community: '/community',
	profile: '/profile',
	voice: '/voice',
	notifications: '/notifications',
} as const;

export const expertCopy = {
	metaTitle: 'Hỏi đáp chuyên gia — NomoGreen AI',
	metaDescription:
		'Gửi câu hỏi cho kỹ sư bảo vệ thực vật, bác sĩ thú y và chuyên gia trồng trọt, nhận câu trả lời trong ngày.',
	headerTitle: 'Hỏi đáp chuyên gia',
	headerSubtitle: 'Kỹ sư, bác sĩ thú y trả lời trong ngày',
	composerLabel: 'Câu hỏi gửi chuyên gia',
	composerPlaceholder: 'Cô muốn hỏi gì? Ví dụ: “Lá bắp cải có lỗ thủng, sâu xanh nhỏ, phun gì?”',
	addPhotoLabel: 'Thêm ảnh',
	voiceLabel: 'Nói',
	sendLabel: 'Gửi câu hỏi',
	expertsTitle: 'Chuyên gia đang trực',
	expertsAll: 'Tất cả',
	expertOnlineLabel: 'Đang trực',
	questionsTitle: 'Câu hỏi của tôi',
	questionsAll: 'Xem hết',
	questionsLess: 'Thu gọn',
	answeredLabel: 'Đã trả lời',
	pendingLabel: 'Chờ trả lời',
	questionTimeNow: 'Vừa xong',
	expertAnswerPrefix: 'Chuyên gia trả lời:',
	callExpertLabel: 'Gọi',
	toasts: {
		photoPending: 'Gửi ảnh kèm câu hỏi sẽ sớm hoạt động.',
		sent: 'Đã gửi câu hỏi đến chuyên gia.',
		emptyQuestion: 'Cô nhập câu hỏi trước khi gửi nhé.',
		allExperts: 'Đang hiển thị tất cả chuyên gia đang trực.',
		cameraPending: 'Chụp ảnh chẩn đoán sẽ sớm hoạt động. Cô hỏi bằng giọng nói ngay được nhé.',
		historyEmpty: 'Chưa có lịch sử hỏi đáp.',
	},
} as const;

export const expertList = [
	{
		id: 'hoa',
		name: 'KS. Trần Hòa',
		role: 'Bảo vệ thực vật',
		icon: 'trong-trot',
		initial: 'H',
		phone: '1900000126',
		online: true,
	},
	{
		id: 'nam',
		name: 'BS. Lê Nam',
		role: 'Thú y',
		icon: 'vat-tu',
		initial: 'N',
		phone: '1900000127',
		online: true,
	},
	{
		id: 'an',
		name: 'KS. Nguyễn Văn An',
		role: 'Trồng trọt',
		icon: 'trong-trot',
		initial: 'A',
		phone: '1900000128',
		online: true,
	},
] as const;

export interface ExpertQuestion {
	id: string;
	question: string;
	answered: boolean;
	timeLabel: string;
	answerAuthor?: string;
	answer?: string;
}

export const expertQuestions: ExpertQuestion[] = [
	{
		id: 'ga-ta',
		question: 'Gà ta 3 tháng đi phân sáp lẫn máu, có lây cả đàn không?',
		answered: true,
		timeLabel: 'Hôm nay 07:10 · BS. Lê Nam',
		answerAuthor: 'BS. Lê Nam',
		answer:
			'Nghi cầu trùng. Cô tách 3 con bệnh, thay trấu khô và sát trùng chuồng ngay, cho uống thuốc theo liều.',
	},
	{
		id: 'sau-to',
		question: 'Rau cải ngọt bị sâu tơ, phun gì an toàn cho cả nhà?',
		answered: true,
		timeLabel: 'Hôm qua 16:20 · KS. Trần Hòa',
		answerAuthor: 'KS. Trần Hòa',
		answer:
			'Bắt tay buổi sáng, đặt bẫy dính vàng và dùng chế phẩm Bt; cách ly 5–7 ngày trước khi hái.',
	},
];
