import type {
	ActionTypeOption,
	AlternativePlan,
	ExtensionContact,
	FoodSafetyItem,
	PreHarvestResult,
	ProductOption,
	RuleCheckItem,
	SafetyWindowData,
	TargetOption,
	WeatherAdvice,
} from '#lib/features/safety';

export const safetyActionTypes: ActionTypeOption[] = [
	{
		value: 'spray',
		label: 'Phun thuốc',
		icon: 'vat-tu',
		description: 'Kiểm tra thuốc, liều, thời tiết và cách ly',
	},
	{
		value: 'fertilize',
		label: 'Bón phân',
		icon: 'thuc-an',
		description: 'Kiểm tra liều và thời điểm bón',
	},
	{
		value: 'water',
		label: 'Tưới nước',
		icon: 'tuoi',
		requiresProduct: false,
		description: 'Kiểm tra thời tiết và độ ẩm đất',
	},
	{
		value: 'harvest',
		label: 'Thu hoạch',
		icon: 'trong-trot',
		requiresProduct: false,
		description: 'Chuyển sang kiểm tra trước thu hoạch',
	},
];

export const safetyTargets: TargetOption[] = [
	{
		id: 'cai_ngot_l2',
		name: 'Cải ngọt',
		subtitle: 'Luống 2',
		stage: 'Sắp thu hoạch',
		icon: 'trong-trot',
	},
	{
		id: 'bap_cai_l6',
		name: 'Bắp cải',
		subtitle: 'Luống 6',
		stage: 'Đang cuốn bắp',
		icon: 'trong-trot',
	},
	{
		id: 'dua_leo_g2',
		name: 'Dưa leo',
		subtitle: 'Giàn 2',
		stage: 'Đang ra quả',
		icon: 'trong-trot',
	},
	{ id: 'ga_thit_30', name: 'Gà thịt', subtitle: '30 con', stage: '105 ngày tuổi', icon: 'ga' },
];

export const safetyProducts: ProductOption[] = [
	{
		id: 'abagreen',
		name: 'AbaGreen 3.6EC',
		activeIngredient: 'Abamectin 3.6%',
		dosageHint: '10–12 ml/bình 16 lít',
		withdrawalPeriod: '7 ngày',
		source: 'inventory',
	},
	{
		id: 'bt_green',
		name: 'Bt-Green WP',
		activeIngredient: 'Bacillus thuringiensis',
		dosageHint: '5–10 ml/bình 16 lít',
		withdrawalPeriod: 'Không cần cách ly theo nhãn',
		source: 'inventory',
	},
	{
		id: 'npk',
		name: 'NPK 16-16-8',
		activeIngredient: 'Đạm – Lân – Kali',
		dosageHint: '20–30 g/gốc',
		source: 'inventory',
	},
];

export const doseRecommendations: Record<string, { min: number; max: number; unit: string }> = {
	abagreen: { min: 10, max: 12, unit: 'ml/bình' },
	bt_green: { min: 5, max: 10, unit: 'ml/bình' },
	npk: { min: 20, max: 30, unit: 'g/gốc' },
};

export const safetyWindowSample: SafetyWindowData = {
	targetName: 'Dưa leo · Giàn 2',
	productName: 'Emaben 2.0EC',
	activeIngredient: 'Emamectin benzoate',
	dose: '10 ml/bình 16 lít',
	lastUsedAt: '12/12 17:30',
	safeAt: '18/12 17:30',
	remainingDays: 3,
	totalDays: 6,
	sensitiveGroups: ['Trẻ nhỏ', 'Người cao tuổi'],
	sensitiveSafeAt: '20/12 17:30',
	reminderSet: false,
};

export const safetyWindowSafeSample: SafetyWindowData = {
	targetName: 'Cải ngọt · Luống 2',
	productName: 'AbaGreen 3.6EC',
	activeIngredient: 'Abamectin 3.6%',
	dose: '10 ml/bình 16 lít',
	lastUsedAt: '08/12 07:30',
	safeAt: '15/12 07:30',
	remainingDays: 0,
	totalDays: 7,
};

export const foodSafetyItems: FoodSafetyItem[] = [
	{
		id: 'cai_ngot_l2',
		name: 'Cải ngọt',
		subtitle: 'Luống 2',
		status: 'safe',
		detail: 'Đã qua 7 ngày cách ly',
		productName: 'AbaGreen 3.6EC',
		activeIngredient: 'Abamectin 3.6%',
		safeAt: '15/12 07:30',
		icon: 'trong-trot',
	},
	{
		id: 'dua_leo_g2',
		name: 'Dưa leo',
		subtitle: 'Giàn 2',
		status: 'waiting',
		productName: 'Emaben 2.0EC',
		activeIngredient: 'Emamectin benzoate',
		detail: 'Còn 3 ngày cách ly',
		safeAt: '18/12 17:30',
		icon: 'trong-trot',
	},
	{
		id: 'rau_muong_l4',
		name: 'Rau muống',
		subtitle: 'Luống 4',
		status: 'caution',
		detail: 'Đã hết cách ly nhưng nên đợi thêm 2 ngày cho trẻ nhỏ',
		safeAt: '17/12',
		icon: 'trong-trot',
	},
	{
		id: 'trung_ga',
		name: 'Trứng gà',
		subtitle: '12 mái đẻ',
		status: 'forbidden',
		productName: 'ToltraVet 2.5%',
		detail: 'Đang trong thời gian ngưng thuốc',
		safeAt: '30/12 17:00',
		icon: 'trung',
	},
];

export const ruleItemsSample: RuleCheckItem[] = [
	{
		code: 'BR-DC-07',
		label: 'Không có điều kiện cứng nào',
		detail: 'Đúng đối tượng, đúng liều, không mưa trong 24 giờ tới.',
		remediation: 'Giữ nguyên liều và thời điểm dự định.',
		severity: 'pass',
	},
	{
		code: 'BR-X-02',
		label: 'Thuốc độc với ong, cây đang ra hoa',
		detail: 'Nên phun chiều muộn và che tổ ong nếu có.',
		remediation: 'Phun sau 16:00 hoặc che/đóng tổ ong.',
		severity: 'warning',
	},
];

export const alternativePlansSample: AlternativePlan[] = [
	{
		id: 'neem',
		title: 'Thuốc cách ly ngắn hơn (neem / Azadirachtin)',
		detail: 'Thời gian cách ly ngắn hơn, cần đọc kỹ nhãn.',
		tag: 'Hóa học',
		nonChemical: false,
	},
	{
		id: 'bt',
		title: 'Bt-Green WP sinh học',
		detail: 'Không cần cách ly theo nhãn, an toàn cho ong.',
		tag: 'Sinh học',
		nonChemical: true,
	},
	{
		id: 'harvest_first',
		title: 'Hái trước lứa này rồi xử lý lứa sau',
		detail: 'Chỉ hái phần đã đủ ngày cách ly, không hái bớt quả đang cách ly.',
		tag: 'Canh tác',
		nonChemical: true,
	},
];

export const preHarvestSafeSample: PreHarvestResult = {
	outcome: 'safe',
	conclusion: 'Cải ngọt đã an toàn để cả nhà ăn từ hôm nay.',
	targetName: 'Cải ngọt · Luống 2',
	productName: 'AbaGreen 3.6EC',
	activeIngredient: 'Abamectin 3.6%',
	safeAt: '15/12 07:30',
	adultsSafeAt: '15/12 07:30',
	sensitiveSafeAt: '15/12 07:30',
	sensitiveGroups: ['Trẻ nhỏ', 'Người cao tuổi'],
	completeness: 95,
	criteria: [
		{ state: 'pass', text: 'Phun lần cuối 08/12, đã qua 7 ngày cách ly' },
		{ state: 'pass', text: 'Không có hoạt chất cấm trong lịch sử vụ' },
		{ state: 'pass', text: 'Nhật ký đầy đủ, không có cờ cảnh báo' },
	],
	reasons: [
		{
			code: 'BR-HV-05',
			label: 'Nhật ký đầy đủ 95%',
			remediation: 'Có thể thu hoạch và ghi nhận sản lượng.',
			severity: 'pass',
		},
	],
};

export const preHarvestCautionSample: PreHarvestResult = {
	outcome: 'caution',
	conclusion: 'Rau muống đã hết cách ly cho người lớn, nhưng nên đợi thêm 2 ngày cho trẻ nhỏ.',
	targetName: 'Rau muống · Luống 4',
	productName: 'AbaGreen 3.6EC',
	activeIngredient: 'Abamectin 3.6%',
	safeAt: '15/12',
	adultsSafeAt: '15/12',
	sensitiveSafeAt: '17/12',
	sensitiveGroups: ['Trẻ nhỏ', 'Người cao tuổi'],
	completeness: 80,
	criteria: [
		{ state: 'pass', text: 'Đã qua 7 ngày cách ly' },
		{ state: 'warn', text: 'Phun 2 loại thuốc liền nhau trong 14 ngày' },
		{ state: 'warn', text: 'Nhà có trẻ nhỏ nên chờ thêm 2 ngày' },
	],
	reasons: [
		{
			code: 'BR-HV-06',
			label: 'Cộng dồn 2 hoạt chất trong cửa sổ gần',
			remediation: 'Người lớn dùng được từ 15/12; trẻ nhỏ đợi đến 17/12.',
			severity: 'warning',
		},
	],
};

export const preHarvestNotYetSample: PreHarvestResult = {
	outcome: 'not_yet',
	conclusion: 'Chưa nên thu hoạch dưa leo: còn 3 ngày thời gian cách ly.',
	targetName: 'Dưa leo · Giàn 2',
	productName: 'Emaben 2.0EC',
	activeIngredient: 'Emamectin benzoate',
	safeAt: '18/12 17:30',
	adultsSafeAt: '18/12 17:30',
	sensitiveSafeAt: '20/12 17:30',
	sensitiveGroups: ['Trẻ nhỏ', 'Người cao tuổi'],
	completeness: 85,
	criteria: [
		{ state: 'fail', text: 'Phun 12/12 17:30, cách ly 6 ngày — an toàn từ 18/12 17:30' },
		{ state: 'warn', text: 'Dự báo mưa 17/12, nên kiểm tra lại độ ẩm trước khi hái' },
	],
	prepTip:
		'Rửa hoặc gọt vỏ không loại bỏ hết thuốc đã ngấm vào quả; không hái bớt quả để bỏ. Chờ đủ ngày an toàn rồi kiểm tra lại.',
	reasons: [
		{
			code: 'BR-PHI-01',
			label: 'Còn trong thời gian cách ly',
			detail: 'Phun Emaben 2.0EC 12/12 17:30, nhãn cách ly 6 ngày.',
			remediation: 'Chờ đến 18/12 17:30 rồi kiểm tra lại trước khi thu hoạch.',
			severity: 'critical',
		},
	],
};

export const extensionContactSample: ExtensionContact = {
	name: 'Bác sĩ Nguyễn Văn An',
	role: 'Thú y xã',
	area: 'Xã Uy Nỗ, Đông Anh',
	phone: '0901234567',
	hours: '7:30–17:00',
	support: 'Khám đàn, tư vấn phòng dịch, hướng dẫn xử lý xác',
};

export const weatherAdviceSafe: WeatherAdvice = {
	tone: 'safe',
	title: 'Thời tiết thuận lợi',
	detail: 'Không mưa trong 24 giờ tới, gió nhẹ, nhiệt độ 22–26°C.',
	rainProbability: 10,
	wind: 'Nhẹ 2 m/s',
	temperature: '24°C',
};

export const weatherAdviceCaution: WeatherAdvice = {
	tone: 'caution',
	title: 'Dự báo mưa 80% chiều nay',
	detail: 'Nên phun sáng mai sau khi trời hửng để tránh rửa trôi thuốc.',
	suggestedTimeLabel: 'Sáng mai 18/12 · 06:00–09:00',
	rainProbability: 80,
	wind: 'Nhẹ 2 m/s',
	temperature: '22°C',
};
