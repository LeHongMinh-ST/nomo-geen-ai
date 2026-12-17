/**
 * Copy, routes and sample data for the voice conversation screens:
 * voice log (talk to log work / ask) and first-run setup by voice.
 * UI copy is Vietnamese; identifiers and comments stay English.
 */
export const voiceRoutes = {
	home: '/home',
	voice: '/voice',
	setup: '/setup',
	setupDone: '/setup/done',
	expert: '/expert',
} as const;

export const voiceLogCopy = {
	title: 'Nói với NomoGreen',
	metaDescription: 'Nói với NomoGreen để ghi nhật ký hoặc hỏi nhanh việc trồng trọt, chăn nuôi.',
	backLabel: 'Quay lại',
	listening: 'Đang nghe cô nói…',
	listeningHint: 'Cô cứ nói việc vừa làm, em sẽ tạo bản nháp và xin xác nhận trước khi lưu.',
	stopHint: 'Bấm để dừng khi nói xong',
	stopLabel: 'Dừng ghi âm và gửi',
	processing: 'Đang hiểu cô nói…',
	typeInstead: 'Gõ chữ thay vì nói',
	backToSpeak: 'Quay lại nói',
	typeLabel: 'Nhập điều cô muốn nói',
	typePlaceholder: 'Ví dụ: Sáng nay tôi tưới nước cho luống cải ngọt',
	send: 'Gửi nội dung',
	confirmContext: 'Ghi nhật ký bằng giọng nói',
	clarifyContext: 'Ghi nhật ký bằng giọng nói',
	askAnother: 'Hỏi câu khác',
	askExpert: 'Hỏi chuyên gia',
	goHome: 'Về trang chủ',
	readAloudErrorTitle: 'Chưa đọc được câu trả lời',
	answerUnavailable: 'Chưa có câu trả lời để gửi phản hồi.',
	lazyLoadErrorTitle: 'Chưa mở được màn nói chuyện',
	lazyLoadErrorDescription: 'Không tải được giao diện. Vui lòng kiểm tra mạng và thử lại.',
	lazyLoadRetry: 'Thử lại',
	recordAgain: 'Ghi tiếp',
	retry: 'Nói lại',
	captureErrorTitle: 'Chưa gửi được',
	micUnavailable: 'Không mở được mic. Cô có thể gõ chữ thay vì nói.',
	blockedTitle: 'Chưa lưu — hành động ngoài phạm vi',
	blockedFallback:
		'Thao tác dùng thuốc, bón phân hoặc hóa chất chưa được hỗ trợ ở giai đoạn này nên mình không lưu.',
	savedTitle: 'Đã lưu vào nhật ký',
	savedBody: 'NomoGreen đã ghi việc này vào nhật ký của cô.',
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

export const setupCopy = {
	title: 'Thiết lập bằng giọng nói',
	metaDescription: 'NomoGreen hỏi vài câu để ghi lại cây trồng, vật nuôi và diện tích nhà cô.',
	logoAlt: 'NomoGreen',
	skip: 'Bỏ qua',
	progress: (step: number, total: number) => `Câu ${step}/${total} · Chỉ cần nói, NomoGreen tự ghi`,
	recorded: 'NomoGreen đã ghi',
	micHint: 'Bấm và nói câu trả lời',
	micListening: 'Đang nghe cô nói… bấm để dừng',
	micLabel: 'Bấm để trả lời bằng giọng nói',
	stopLabel: 'Dừng và ghi câu trả lời',
	typeInstead: 'Gõ chữ thay vì nói',
	typeLabel: 'Nhập câu trả lời',
	typePlaceholder: 'Nhập câu trả lời của cô',
	send: 'Gửi câu trả lời',
	closeType: 'Quay lại nói',
	careQuestionFallback: 'Cây/con nhà mình chăm sóc thế nào ạ?',
} as const;

export const setupSteps = [
	{
		id: 'location',
		question: 'Cô Lan ở đâu ạ? Cô nói xã, huyện, tỉnh để báo thời tiết cho đúng.',
		sample: 'Xã Uy Nỗ, Đông Anh, Hà Nội',
	},
	{
		id: 'production',
		question: 'Cô Lan đang trồng cây gì, nuôi con gì ạ?',
		sample: 'Nhà tôi trồng cải ngọt, cà chua, bắp cải, nuôi hơn 30 con gà với cái ao cá',
	},
	{
		id: 'area',
		question: 'Vườn rau rộng khoảng bao nhiêu? Cô nói theo sào hay mét vuông đều được.',
		sample: 'Khoảng 1/3 sào',
	},
	{
		id: 'care',
		question: 'Gà và ao cá nhà mình nuôi thế nào ạ?',
		sample: 'Gà nuôi thả vườn, ao cá chưa rõ diện tích',
	},
] as const;

export const setupDoneCopy = {
	title: 'Xong rồi, cô Lan!',
	metaDescription: 'NomoGreen đã ghi lại thông tin trồng trọt, chăn nuôi của nhà cô.',
	body: 'NomoGreen đã ghi lại thông tin nhà cô.',
	bodyHint: 'Sai chỗ nào cô cứ nói để sửa.',
	weatherHint: 'dùng để báo thời tiết',
	homeCta: 'Vào trang chủ',
	editCta: 'Nói để sửa',
} as const;
