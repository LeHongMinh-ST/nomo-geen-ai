import type {
	CareTemplateData,
	CropDetailData,
	FarmSummaryData,
	FeedPlanData,
	GrowthStage,
	HarvestUpcomingItem,
	HerdData,
	LogEntry,
	ProductionUnitData,
	QuickLogOption,
	ReminderData,
	RescheduleProposal,
	SeasonalityData,
	TemplateTask,
	TodayTask,
	UtilityGroup,
	UtilityShortcut,
	VaccinationItem,
	WeatherAlertData,
	WeatherPanelData,
	WeeklyHealthData,
} from '#lib/features/farm';

export const sampleFarm: FarmSummaryData = {
	name: 'Vườn nhà cô Lan',
	description: 'Vườn · chuồng · ao sau nhà',
	locationLabel: 'Uy Nỗ, Đông Anh, Hà Nội (mẫu)',
	healthScore: 82,
	healthLabel: 'Tốt',
	healthSource: 'Tổng hợp từ nhật ký mẫu',
	weather: {
		summary: 'Nhiều mây, mưa chiều mai',
		temperature: '22°C',
		humidity: '78%',
		rainProbability: 80,
		icon: 'mua',
	},
	counts: [
		{ label: 'loại cây', value: 6, icon: 'trong-trot' },
		{ label: 'con', value: 46, icon: 'ga' },
		{ label: 'ao cá', value: 1, icon: 'ao-nuoc' },
	],
	domains: ['crop', 'livestock', 'aqua'],
};

export const weatherAlertWarn: WeatherAlertData = {
	id: 'alert-rain',
	tone: 'warn',
	title: 'Mưa lớn chiều mai 16/12 (80%)',
	description: 'Hoãn phun thuốc; đất sẽ đủ ẩm nên cân nhắc dời lịch tưới.',
	timing: 'Dự báo 15:00–19:00',
	actions: ['Hoãn phun thuốc nếu chưa phun', 'Khơi rãnh thoát nước quanh ao'],
};

export const weatherAlertDanger: WeatherAlertData = {
	id: 'alert-cold',
	tone: 'danger',
	title: 'Rét đậm đêm 18–20/12',
	description: 'Nhiệt độ thấp nhất 11°C; giữ ấm chuồng gà, nâng mực nước ao.',
	timing: 'Đêm 18–20/12',
	actions: ['Lót trấu, che nilon cho chuồng gà', 'Nâng mực nước ao, giảm khẩu phần cá'],
};

export const utilityGroups: UtilityGroup[] = [
	{ id: 'crop', label: 'Trồng trọt' },
	{ id: 'livestock', label: 'Chăn nuôi & thủy sản' },
	{ id: 'safety', label: 'An toàn thực phẩm' },
	{ id: 'market', label: 'Thị trường & quản lý' },
	{ id: 'community', label: 'Cộng đồng' },
];

export const utilityShortcuts: UtilityShortcut[] = [
	{ id: 'diagnose', label: 'Chẩn đoán ảnh', icon: 'may-anh', groupId: 'crop' },
	{ id: 'label', label: 'Đọc nhãn', icon: 'vat-tu', groupId: 'crop' },
	{ id: 'check', label: 'Kiểm tra AI', icon: 'an-toan', groupId: 'safety' },
	{ id: 'weather', label: 'Thời tiết', icon: 'thoi-tiet', groupId: 'crop' },
	{ id: 'journal', label: 'Nhật ký', icon: 'nhat-ky', groupId: 'market' },
	{ id: 'schedule', label: 'Lịch chăm', icon: 'lich', groupId: 'market', badge: 2 },
	{ id: 'herd', label: 'Sổ đàn', icon: 'ga', groupId: 'livestock' },
	{ id: 'food', label: 'An toàn bữa ăn', icon: 'trung', groupId: 'safety' },
	{ id: 'price', label: 'Giá cả', icon: 'gia-ca', groupId: 'market' },
	{ id: 'ask', label: 'Hỏi AI', icon: 'sparkle', groupId: 'community' },
	{ id: 'season', label: 'Thời vụ', icon: 'trong-trot', groupId: 'crop' },
	{ id: 'community', label: 'Cộng đồng', icon: 'tin-nhan', groupId: 'community' },
];

export const quickLogOptions: QuickLogOption[] = [
	{
		value: 'water',
		label: 'Tưới nước',
		icon: 'tuoi',
		description: 'Ghi nhanh vào nhật ký',
	},
	{
		value: 'fertilize',
		label: 'Bón phân',
		icon: 'thuc-an',
		description: 'Kiểm tra liều và thời điểm trước',
		requiresAiCheck: true,
	},
	{
		value: 'spray',
		label: 'Phun thuốc',
		icon: 'vat-tu',
		description: 'Bắt buộc kiểm tra trước khi phun',
		requiresAiCheck: true,
	},
	{
		value: 'feed',
		label: 'Cho ăn',
		icon: 'thuc-an',
		description: 'Ghi nhanh vào sổ đàn',
	},
	{
		value: 'egg',
		label: 'Thu trứng',
		icon: 'trung',
		description: 'Ghi nhanh số trứng thu được',
	},
];

export const sampleTodayTasks: TodayTask[] = [
	{
		id: 'task-water',
		timeLabel: '07:00',
		title: 'Tưới cải ngọt',
		action: 'water',
		targetName: 'Cải ngọt · Luống 2',
		domain: 'crop',
		note: 'Đất còn ẩm nhẹ sau sương; tưới nhẹ quanh gốc.',
		status: 'pending',
	},
	{
		id: 'task-fertilize',
		timeLabel: '08:30',
		title: 'Bón phân NPK cho cà chua',
		action: 'fertilize',
		targetName: 'Cà chua · Luống 1',
		domain: 'crop',
		note: 'Liều gợi ý 20–30 g/gốc · 24 gốc.',
		status: 'pending',
	},
	{
		id: 'task-spray',
		timeLabel: '09:00',
		title: 'Phun AbaGreen phòng sâu tơ',
		action: 'spray',
		targetName: 'Bắp cải · Luống 6',
		domain: 'crop',
		note: 'Cần kiểm tra đối tượng, liều và thời tiết trước khi phun.',
		status: 'pending',
	},
	{
		id: 'task-egg',
		timeLabel: '10:00',
		title: 'Thu trứng gà',
		action: 'egg',
		targetName: 'Gà mái đẻ · 12 con',
		domain: 'livestock',
		note: 'Đàn đang ngưng thuốc — kiểm tra cờ an toàn trước khi dùng.',
		status: 'pending',
	},
	{
		id: 'task-feed-done',
		timeLabel: '06:30',
		title: 'Cho gà ăn sáng',
		action: 'feed',
		targetName: 'Gà thả vườn · 42 con',
		domain: 'livestock',
		status: 'done',
		doneAt: '06:30',
		doneBy: 'Cô Lan',
	},
];

export const sampleHarvestItems: HarvestUpcomingItem[] = [
	{
		id: 'harvest-cai',
		name: 'Cải ngọt',
		kind: 'crop',
		subtitle: 'Luống 2 · 28 ngày sau trồng',
		status: 'safe',
		statusLabel: 'An toàn',
		metrics: [
			{ label: 'Ngày an toàn sớm nhất', value: '15/12 07:30' },
			{ label: 'Sản lượng dự kiến', value: '12 kg' },
		],
	},
	{
		id: 'harvest-dua',
		name: 'Dưa leo',
		kind: 'crop',
		subtitle: 'Giàn 2 · Emaben 2.0EC',
		status: 'waiting',
		statusLabel: 'Đang cách ly · còn 3 ngày',
		safeAt: '18/12 17:30',
		metrics: [
			{ label: 'Hết cách ly', value: '18/12 17:30' },
			{ label: 'Sản lượng dự kiến', value: '20 kg' },
		],
	},
	{
		id: 'harvest-ga',
		name: 'Gà thịt',
		kind: 'herd',
		subtitle: '30 con · ToltraVet 2.5%',
		status: 'waiting',
		statusLabel: 'Ngưng thuốc đến 30/12',
		safeAt: '30/12 17:00',
		metrics: [
			{ label: 'Bán từ', value: '30/12 17:00' },
			{ label: 'Cân nặng TB', value: '1,6 kg/con' },
		],
	},
	{
		id: 'harvest-trung',
		name: 'Trứng gà',
		kind: 'egg',
		subtitle: '12 mái đẻ · thu hằng ngày',
		status: 'forbidden',
		statusLabel: 'Không nên dùng — đàn đang ngưng thuốc',
		metrics: [
			{ label: 'Trứng/ngày', value: '8 quả' },
			{ label: 'Lần thu gần nhất', value: 'Hôm nay 07:00' },
		],
		note: 'Đàn đang trong lịch ngưng thuốc — không đưa vào bữa ăn, nên loại bỏ và vẫn ghi nhận.',
	},
	{
		id: 'harvest-ao',
		name: 'Ao cá sau nhà',
		kind: 'pond',
		subtitle: '300 m² · nước 17°C',
		status: 'caution',
		statusLabel: 'Cần chú ý — kiểm tra nước ao',
		metrics: [
			{ label: 'Nhiệt độ nước', value: '17°C' },
			{ label: 'Quan sát', value: 'Cần theo dõi cá nổi đầu' },
		],
		note: 'Nước dưới 18°C: giảm khẩu phần, nâng mực nước và kiểm tra sáng sớm.',
	},
	{
		id: 'harvest-ca',
		name: 'Cá rô phi + trắm cỏ',
		kind: 'fish',
		subtitle: 'Ao sau nhà · 300 m²',
		status: 'caution',
		statusLabel: 'Cần chú ý — kiểm tra trước thu cá',
		metrics: [
			{ label: 'Cỡ TB', value: '350 g/con' },
			{ label: 'Dự kiến bán', value: '450–500 g/con' },
		],
		note: 'Có vài con mảng trắng như bông; kiểm tra môi trường nước trước thu.',
	},
];

export const growthStages: GrowthStage[] = [
	{ id: 'stage-1', label: 'Gieo', startDay: 0, endDay: 7 },
	{ id: 'stage-2', label: 'Cây con', startDay: 8, endDay: 18 },
	{ id: 'stage-3', label: 'Phát triển lá', startDay: 19, endDay: 30 },
	{ id: 'stage-4', label: 'Thu hoạch', startDay: 31, endDay: 40 },
];

export const productionUnitCrop: ProductionUnitData = {
	id: 'unit-cai',
	kind: 'crop',
	name: 'Cải ngọt',
	subtitle: 'Luống 2 · ~10 m²',
	stageLabel: 'Phát triển lá',
	stageIndex: 2,
	stages: growthStages,
	ageLabel: '28 ngày sau trồng',
	healthScore: 82,
	healthLabel: 'Tốt',
	nextTask: { title: 'Kiểm tra sâu tơ mặt dưới lá non', dueLabel: 'Hôm nay 16:00' },
	stats: [
		{ label: 'Số gốc', value: '24 gốc' },
		{ label: 'Ngày gieo', value: '10/11/2026' },
	],
	status: 'ok',
	statusLabel: 'Ổn định',
};

export const productionUnitHerd: ProductionUnitData = {
	id: 'unit-ga',
	kind: 'herd',
	name: 'Gà thả vườn',
	subtitle: '42 con · 30 thịt + 12 mái đẻ',
	stageLabel: 'Giai đoạn vỗ béo / bắt đầu đẻ',
	stageIndex: 2,
	stages: [
		{ id: 'g1', label: 'Gà con', startDay: 1, endDay: 28 },
		{ id: 'g2', label: 'Gà choai', startDay: 29, endDay: 70 },
		{ id: 'g3', label: 'Vỗ béo / đẻ', startDay: 71, endDay: 150 },
	],
	ageLabel: '105 ngày tuổi',
	healthScore: 78,
	healthLabel: 'Theo dõi',
	nextTask: {
		title: 'Nhỏ Newcastle Lasota mũi 2 cho 12 mái đẻ',
		dueLabel: '18/12 07:30 · kiểm tra trước khi tiêm',
	},
	stats: [
		{ label: 'Cân nặng TB', value: '1,6 kg/con' },
		{ label: 'Trứng/ngày', value: '8 quả' },
	],
	status: 'warning',
	statusLabel: 'Cần chú ý',
};

export const productionUnitPond: ProductionUnitData = {
	id: 'unit-ao',
	kind: 'pond',
	name: 'Ao cá sau nhà',
	subtitle: '300 m² · sâu 1,4 m · có sục khí',
	stageLabel: 'Nuôi lớn',
	stageIndex: 1,
	stages: [
		{ id: 'p1', label: 'Thả giống', startDay: 0, endDay: 30 },
		{ id: 'p2', label: 'Nuôi lớn', startDay: 31, endDay: 150 },
		{ id: 'p3', label: 'Thu tỉa / thu hết', startDay: 151, endDay: 240 },
	],
	ageLabel: '4 tháng nuôi',
	healthScore: 68,
	healthLabel: 'Theo dõi',
	nextTask: { title: 'Quan sát cá nổi đầu sáng sớm', dueLabel: 'Hằng ngày 06:00' },
	stats: [
		{ label: 'Lứa thả', value: '600 rô phi + 40 trắm' },
		{ label: 'Cỡ TB', value: '350 g/con' },
	],
	status: 'warning',
	statusLabel: 'Cần chú ý',
};

export const sampleCropDetail: CropDetailData = {
	name: 'Cải ngọt',
	variety: 'Giống địa phương (mẫu)',
	siteLabel: 'Luống 2 · Vườn sau nhà',
	areaLabel: '~10 m²',
	plantedAtLabel: '10/11/2026',
	ageLabel: '28 ngày sau trồng',
	stageLabel: 'Phát triển lá',
	stageIndex: 2,
	stages: growthStages,
	healthScore: 82,
	healthLabel: 'Tốt',
	healthSource: 'Tổng hợp từ nhật ký mẫu',
	harvestWindowLabel: '25–40 ngày sau trồng (dự kiến từ 15/12)',
	nextTask: { title: 'Kiểm tra sâu tơ mặt dưới lá non', dueLabel: 'Hôm nay 16:00' },
};

export const sampleLogEntries: LogEntry[] = [
	{
		id: 'log-1',
		kind: 'spray',
		title: 'Phun AbaGreen 3.6EC',
		targetName: 'Bắp cải · Luống 6',
		detail: '10 ml/bình 16 lít · 2 bình',
		occurredAtLabel: '15/12 07:42',
		dateGroupLabel: 'Hôm nay · 15/12',
		source: 'auto',
		cost: 120000,
		aiChecked: true,
		aiVerdict: 'Phù hợp (mức A)',
		authorName: 'Cô Lan',
		note: 'Cách ly 7 ngày · ăn được từ 22/12 07:30',
	},
	{
		id: 'log-2',
		kind: 'water',
		title: 'Tưới cải ngọt',
		targetName: 'Cải ngọt · Luống 2',
		detail: '~10 lít',
		occurredAtLabel: '15/12 06:35',
		dateGroupLabel: 'Hôm nay · 15/12',
		source: 'voice',
		authorName: 'Cô Lan',
	},
	{
		id: 'log-3',
		kind: 'fertilize',
		title: 'Bón hữu cơ vi sinh cho cà chua',
		targetName: 'Cà chua · Luống 1',
		detail: '1 kg/gốc · 24 gốc',
		occurredAtLabel: '14/12 17:10',
		dateGroupLabel: 'Hôm qua · 14/12',
		source: 'manual',
		cost: 85000,
		aiChecked: true,
		aiVerdict: 'Cần cân nhắc (mức B)',
		overrodeWarning: true,
		syncState: 'pending',
		authorName: 'Cô Lan',
		note: 'Thực hiện dù cảnh báo vì đất đã đủ ẩm sau mưa.',
	},
	{
		id: 'log-4',
		kind: 'egg',
		title: 'Thu trứng gà',
		targetName: 'Gà mái đẻ · 12 con',
		detail: '8 quả',
		occurredAtLabel: '14/12 06:50',
		dateGroupLabel: 'Hôm qua · 14/12',
		source: 'manual',
		syncState: 'failed',
		authorName: 'Cô Lan',
	},
];

export const sampleReminders: ReminderData[] = [
	{
		id: 'rem-1',
		title: 'Tưới cải ngọt',
		kind: 'template',
		status: 'upcoming',
		targetName: 'Cải ngọt · Luống 2',
		timeLabel: '06:30',
		repeatLabel: 'Hằng ngày',
		skipWhenRain: true,
		note: 'Theo quy trình rau ăn lá đã duyệt của vùng.',
	},
	{
		id: 'rem-2',
		title: 'Bón thúc NPK cho cà chua',
		kind: 'free',
		status: 'upcoming',
		targetName: 'Cà chua · Luống 1',
		timeLabel: '07:00',
		dateLabel: '17/12',
		repeatLabel: 'Một lần',
		requiresAiCheck: true,
		note: 'Khi đến giờ sẽ mở kiểm tra trước hành động, không ghi thẳng nhật ký.',
	},
	{
		id: 'rem-3',
		title: 'Tưới rau muống',
		kind: 'free',
		status: 'skipped_rain',
		targetName: 'Rau muống · Luống 4',
		timeLabel: '17:00',
		repeatLabel: 'Hằng ngày',
		skipWhenRain: true,
		rainSkippedReason: 'Dự báo mưa 80% lúc 17:00 — tự bỏ qua theo cài đặt.',
	},
	{
		id: 'rem-4',
		title: 'Cho gà ăn sáng',
		kind: 'template',
		status: 'done',
		targetName: 'Gà thả vườn · 42 con',
		timeLabel: '06:30',
		repeatLabel: 'Hằng ngày',
		doneAtLabel: 'Đã làm lúc 06:30',
	},
];

export const sampleRescheduleProposed: RescheduleProposal = {
	id: 'res-1',
	reminderTitle: 'Tưới cải ngọt · 16/12 15:00',
	reason: 'Chiều mai 16/12 có mưa lớn 80%, đất sẽ đủ ẩm.',
	currentTimeLabel: '16/12 15:00',
	suggestedTimeLabel: '17/12 06:30',
	status: 'proposed',
};

export const sampleRescheduleKept: RescheduleProposal = {
	...sampleRescheduleProposed,
	id: 'res-2',
	status: 'kept',
};

export const sampleRescheduleAccepted: RescheduleProposal = {
	...sampleRescheduleProposed,
	id: 'res-3',
	status: 'accepted',
};

export const sampleTemplateTasks: TemplateTask[] = [
	{
		id: 'tt-1',
		title: 'Gieo hạt / trồng cây con',
		dayOffset: 0,
		stage: 'Gieo trồng',
		done: true,
		note: 'Cải ngọt · Luống 2 · ~10 m² (mẫu)',
	},
	{
		id: 'tt-2',
		title: 'Tưới lần đầu giữ ẩm',
		dayOffset: 1,
		stage: 'Cây con',
	},
	{
		id: 'tt-3',
		title: 'Tỉa cây, dặm cây yếu',
		dayOffset: 7,
		stage: 'Cây con',
	},
	{
		id: 'tt-4',
		title: 'Bón thúc phân hữu cơ vi sinh',
		dayOffset: 10,
		stage: 'Phát triển lá',
		requiresAiCheck: true,
		note: 'Kiểm tra liều và thời điểm trước khi bón.',
	},
	{
		id: 'tt-5',
		title: 'Kiểm tra sâu tơ mặt dưới lá',
		dayOffset: 18,
		stage: 'Phát triển lá',
	},
	{
		id: 'tt-6',
		title: 'Kiểm tra trước thu hoạch và thu cải ngọt',
		dayOffset: 30,
		stage: 'Thu hoạch',
		note: 'Dự kiến thu 25–40 ngày sau trồng tùy thời tiết.',
	},
];

export const sampleCareTemplate: CareTemplateData = {
	id: 'tpl-rau-an-la',
	name: 'Rau ăn lá 25–40 ngày',
	kindLabel: 'Cây trồng · Rau ăn lá',
	regionLabel: 'Đồng bằng Bắc Bộ',
	description: '4 giai đoạn · 14 việc · mốc tính theo ngày sau trồng.',
	durationLabel: '25–40 ngày',
	taskCount: 14,
	status: 'approved',
	sourceLabel: 'Bộ NN & PTNT / Cục Trồng trọt (mẫu)',
	approvedBy: 'Chuyên gia khuyến nông vùng',
	approvedAtLabel: '01/11/2026',
	stages: growthStages,
	tasks: sampleTemplateTasks,
};

export const sampleCareTemplatePending: CareTemplateData = {
	...sampleCareTemplate,
	id: 'tpl-ga',
	name: 'Nuôi gà ta thả vườn 4–5 tháng',
	kindLabel: 'Chăn nuôi · Gà',
	description: '4 giai đoạn · 26 việc · mốc tính theo ngày nuôi.',
	durationLabel: '4–5 tháng',
	taskCount: 26,
	status: 'pending',
	sourceLabel: 'Cục Chăn nuôi và Thú y (mẫu)',
	approvedBy: 'Chờ chuyên gia thú y vùng duyệt',
	approvedAtLabel: '',
};

export const sampleWeeklyHealth: WeeklyHealthData = {
	weekLabel: 'Tuần này · 09–15/12 (mẫu)',
	lines: [
		'Đã ghi 9 hoạt động cho 3 đơn vị sản xuất trong tuần.',
		'Cải ngọt luống 2 và bắp cải luống 6 đã qua kiểm tra trước thu hoạch.',
		'Dưa leo giàn 2 còn 3 ngày cách ly; đàn gà thịt ngưng thuốc đến 30/12.',
	],
	score: 82,
	scoreLabel: 'Điểm sức khỏe tuần',
	deltaLabel: '+6 so với tuần trước',
	highlights: [
		{ label: 'Nhật ký đầy đủ', value: '95%', tone: 'safe' },
		{ label: 'Việc đã làm', value: '7/9', tone: 'info' },
		{ label: 'Cần xem lại', value: '1 cảnh báo', tone: 'warn' },
	],
	sourceLabel: 'Tổng hợp từ nhật ký mẫu; không thay thế tư vấn chuyên gia.',
};

export const sampleWeatherPanel: WeatherPanelData = {
	communeLabel: 'Xã Uy Nỗ, Đông Anh (mẫu)',
	updatedAtLabel: '15/12/2026 · 06:00',
	current: {
		temperature: '22°C',
		condition: 'Nhiều mây, có mưa chiều',
		icon: 'mua',
		humidity: '78%',
		rainProbability: 80,
		wind: 'Đông Nam 8 km/h',
		uv: '3',
	},
	hourly: [
		{
			timeLabel: '06:00',
			temperature: '20°C',
			condition: 'Mây',
			icon: 'thoi-tiet',
			rainProbability: 10,
		},
		{
			timeLabel: '09:00',
			temperature: '23°C',
			condition: 'Mây',
			icon: 'thoi-tiet',
			rainProbability: 20,
		},
		{
			timeLabel: '12:00',
			temperature: '26°C',
			condition: 'Nắng nhẹ',
			icon: 'thoi-tiet',
			rainProbability: 35,
		},
		{ timeLabel: '15:00', temperature: '24°C', condition: 'Mưa', icon: 'mua', rainProbability: 80 },
		{
			timeLabel: '18:00',
			temperature: '22°C',
			condition: 'Mưa nhỏ',
			icon: 'mua',
			rainProbability: 65,
		},
		{
			timeLabel: '21:00',
			temperature: '21°C',
			condition: 'Mây',
			icon: 'thoi-tiet',
			rainProbability: 30,
		},
	],
	daily: [
		{
			dateLabel: '16/12',
			weekdayLabel: 'Th 4',
			condition: 'Mưa lớn',
			icon: 'mua',
			minTemp: '20°C',
			maxTemp: '25°C',
			rainProbability: 80,
			rainAmountLabel: '35 mm',
		},
		{
			dateLabel: '17/12',
			weekdayLabel: 'Th 5',
			condition: 'Ít mây',
			icon: 'thoi-tiet',
			minTemp: '18°C',
			maxTemp: '26°C',
			rainProbability: 20,
		},
		{
			dateLabel: '18/12',
			weekdayLabel: 'Th 6',
			condition: 'Rét đậm',
			icon: 'thoi-tiet',
			minTemp: '11°C',
			maxTemp: '18°C',
			rainProbability: 10,
		},
		{
			dateLabel: '19/12',
			weekdayLabel: 'Th 7',
			condition: 'Rét đậm',
			icon: 'thoi-tiet',
			minTemp: '11°C',
			maxTemp: '17°C',
			rainProbability: 10,
		},
		{
			dateLabel: '20/12',
			weekdayLabel: 'CN',
			condition: 'Rét đậm',
			icon: 'thoi-tiet',
			minTemp: '12°C',
			maxTemp: '18°C',
			rainProbability: 10,
		},
		{
			dateLabel: '21/12',
			weekdayLabel: 'Th 2',
			condition: 'Nắng nhẹ',
			icon: 'thoi-tiet',
			minTemp: '14°C',
			maxTemp: '21°C',
			rainProbability: 15,
		},
		{
			dateLabel: '22/12',
			weekdayLabel: 'Th 3',
			condition: 'Ít mây',
			icon: 'thoi-tiet',
			minTemp: '15°C',
			maxTemp: '23°C',
			rainProbability: 10,
		},
	],
	sprayWindows: [
		{
			id: 'sw-1',
			timeLabel: '06:00–08:00 sáng 17/12',
			quality: 'good',
			label: 'Tốt để phun',
			detail: 'Mưa thấp, gió nhẹ.',
			rainProbability: 10,
		},
		{
			id: 'sw-2',
			timeLabel: '10:00–12:00 hôm nay',
			quality: 'fair',
			detail: 'Nắng gắt, nhiệt độ tăng nhanh.',
			rainProbability: 35,
		},
		{
			id: 'sw-3',
			timeLabel: '15:00–17:00 hôm nay',
			quality: 'avoid',
			label: 'Không nên phun',
			detail: 'Mưa lớn 80%, thuốc dễ bị rửa trôi.',
			rainProbability: 80,
		},
	],
	alerts: [weatherAlertWarn],
	sourceLabel: 'Dữ liệu dự báo theo xã (mẫu Design System)',
};

const monthCrops: Record<number, string[]> = {
	1: ['Cải ngọt', 'Cải chíp', 'Xà lách'],
	2: ['Cải ngọt', 'Rau mùi', 'Hành lá'],
	3: ['Dưa leo', 'Cà chua', 'Bí ngô'],
	4: ['Dưa leo', 'Mướp', 'Rau đay'],
	5: ['Cà chua', 'Rau muống', 'Mồng tơi'],
	6: ['Rau muống', 'Mồng tơi', 'Cải xanh'],
	7: ['Cải xanh', 'Su hào', 'Bắp cải'],
	8: ['Su hào', 'Bắp cải', 'Dưa leo'],
	9: ['Bắp cải', 'Su hào', 'Xà lách'],
	10: ['Cải ngọt', 'Cải chíp', 'Xà lách'],
	11: ['Cải ngọt', 'Cải chíp', 'Bắp cải'],
	12: ['Cải ngọt', 'Cải chíp', 'Xà lách', 'Hành lá', 'Rau mùi'],
};

export const sampleSeasonality: SeasonalityData = {
	regionLabel: 'Đồng bằng Bắc Bộ (mẫu)',
	currentMonth: 12,
	advice:
		'Tết 2027 rơi vào 6/2, còn ~50 ngày: gieo cải ngọt/cải chíp/xà lách 30–40 ngày kịp; su hào/bắp cải không kịp (mẫu).',
	months: Array.from({ length: 12 }, (_, index) => {
		const month = index + 1;
		const isCurrent = month === 12;
		return {
			month,
			label: `Tháng ${month}`,
			lunarLabel: isCurrent ? 'Th 11 âm' : '',
			crops: monthCrops[month] ?? [],
			livestock:
				month === 12 || month === 1
					? ['Giữ ấm chuồng gà', 'Sát trùng chuồng 2 tuần/lần']
					: ['Tiêm phòng theo lịch vùng'],
			aquaculture:
				month === 12 || month === 1
					? ['Không thả cá giống khi nước <20°C', 'Nâng mực nước, giảm ăn khi rét']
					: ['Kiểm tra oxy ao buổi sáng'],
			note: isCurrent
				? 'Tháng cuối năm: ưu tiên rau ngắn ngày kịp Tết, giữ ấm chuồng và ao.'
				: undefined,
			current: isCurrent,
		};
	}),
	sourceLabel: 'Lịch thời vụ mẫu theo vùng (chưa phải dữ liệu vận hành)',
	updatedAtLabel: 'Cập nhật 01/11/2026',
};

export const sampleHerd: HerdData = {
	id: 'herd-ga-tha-vuon',
	name: 'Đàn gà thả vườn',
	speciesLabel: 'Gà ta',
	purposeLabel: '30 thịt · 12 mái đẻ',
	count: 42,
	countUnit: 'con',
	breakdownLabel: '30 gà thịt · 12 mái đẻ',
	ageLabel: '105 ngày tuổi',
	avgWeightLabel: '1,6 kg/con',
	eggsPerDayLabel: '8 quả/ngày',
	feedPerDayLabel: '3,2 kg/ngày',
	feedStockLabel: 'Còn 25 kg · đủ 7 ngày',
	withdrawalStatus: 'waiting',
	withdrawalLabel: 'Ngưng thuốc · còn 14 ngày',
	withdrawalUntilLabel: '30/12 17:00',
	healthLabel: 'Ổn định · đã tiêm phòng mũi 1',
	note: 'Nhắc Newcastle Lasota mũi 2 cho 12 mái đẻ ngày 18/12.',
};

export const sampleFeedPlan: FeedPlanData = {
	feedName: 'Cám viên 28% đạm (mẫu)',
	amountPerDayLabel: '3,2 kg/ngày cả đàn',
	stockLabel: 'Còn 25 kg',
	daysLeft: 7,
	mealsPerDay: 3,
	mealTimes: ['06:30', '11:30', '16:30'],
	status: 'ok',
	note: 'Chia 3 bữa, theo dõi lượng cám còn lại trong máng.',
};

export const sampleFeedPlanLow: FeedPlanData = {
	...sampleFeedPlan,
	feedName: 'Cám gà con (mẫu)',
	amountPerDayLabel: '1,8 kg/ngày',
	stockLabel: 'Còn 3 kg',
	daysLeft: 2,
	status: 'low',
	statusLabel: 'Sắp hết — cần bổ sung',
};

export const sampleVaccinationItems: VaccinationItem[] = [
	{
		id: 'vac-newcastle',
		name: 'Newcastle Lasota mũi 2',
		method: 'Nhỏ mắt/mũi',
		doseLabel: '1 liều/con',
		dueDayLabel: '18 Th12',
		dueDateLabel: '18/12/2026',
		status: 'due',
		note: '12 mái đẻ · mũi tiếp theo ~18/06/2027.',
		requiresCheck: true,
	},
	{
		id: 'vac-gumboro',
		name: 'Gumboro',
		method: 'Cho uống',
		doseLabel: '1 liều/con',
		dueDayLabel: '25 Th11',
		dueDateLabel: '25/11/2026',
		status: 'done',
		doneAtLabel: 'Đã cho uống 25/11 07:30',
	},
	{
		id: 'vac-h5',
		name: 'Cúm gia cầm H5',
		method: 'Tiêm dưới da cổ',
		dueDayLabel: '05 Th01',
		dueDateLabel: '05/01/2027',
		status: 'upcoming',
	},
	{
		id: 'vac-deworm',
		name: 'Tẩy giun',
		method: 'Trộn thức ăn',
		dueDayLabel: '10 Th12',
		dueDateLabel: '10/12/2026',
		status: 'overdue',
		note: 'Trễ 5 ngày — kiểm tra trước khi dùng thuốc.',
		requiresCheck: true,
	},
];

export const sampleMovementInitial = {
	occurredAt: '2026-12-15T08:00',
	recordedBy: 'Cô Lan',
};

export const sampleVaccinationRecordInitial = {
	vaccinatedAt: '2026-12-18T07:30',
	recordedBy: 'Cô Lan',
};

export const sampleEggInitial = {
	count: 8,
	collectedAt: '2026-12-15T07:00',
	note: 'Đàn 12 mái đẻ',
};

export const sampleEggSafeInitial = {
	count: 8,
	collectedAt: '2026-12-15T07:00',
	note: 'Đàn 12 mái đẻ đã qua thời gian ngưng thuốc (mẫu)',
};

export const sampleWeightInitial = {
	sampledAt: '2026-12-15T08:00',
};

export const sampleReminderInitial = {
	title: 'Tưới cải ngọt',
	targetName: 'Cải ngọt · Luống 2',
	kind: 'free' as const,
	repeat: 'daily' as const,
	time: '06:30',
	skipWhenRain: true,
};
