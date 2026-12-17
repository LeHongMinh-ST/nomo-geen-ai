import type { ProductionTypeOption, SpeciesOption } from './types';
/**
 * Copy and routes for the onboarding feature (splash + 3 intro slides).
 * UI copy is Vietnamese; identifiers and comments stay English.
 */
export const ONBOARDING_SLIDE_COUNT = 3;

export const onboardingRoutes = {
	login: '/login',
} as const;

export const splashCopy = {
	logoAlt: 'NomoGreen',
	tagline: 'Sổ tay trồng trọt, chăn nuôi và bữa ăn gia đình',
	taglineLines: ['Sổ tay trồng trọt, chăn nuôi', 'và bữa ăn gia đình'],
	continueLabel: 'Bắt đầu',
	loginPrompt: 'Đã có tài khoản?',
	loginAction: 'Đăng nhập',
} as const;

export const onboardingCopy = {
	skip: 'Bỏ qua',
} as const;

export const onboardingSlides = [
	{
		id: 'ai',
		title: 'Chụp ảnh hoặc nói câu hỏi',
		body: 'Cây bị sâu, con vật bỏ ăn hay nhãn thuốc khó đọc: chụp một tấm hoặc nói ra, NomoGreen trả lời bằng tiếng Việt dễ hiểu.',
		cta: 'Tiếp tục',
	},
	{
		id: 'safety',
		title: 'Ghi ngày phun, nhớ ngày thu hoạch',
		body: 'Ghi loại thuốc bảo vệ cây trồng, thuốc thú y đã dùng và thời gian cách ly. Đến ngày an toàn, NomoGreen nhắc bạn để cả nhà yên tâm dùng.',
		cta: 'Tiếp tục',
	},
	{
		id: 'family',
		title: 'Hôm nay nấu gì cho cả nhà?',
		body: 'Nhập nguyên liệu đang có, NomoGreen gợi ý món dễ nấu, phù hợp với người già và trẻ nhỏ.',
		cta: 'Bắt đầu',
	},
] as const;

export type OnboardingSlide = (typeof onboardingSlides)[number];
export type OnboardingSlideId = OnboardingSlide['id'];
export type OnboardingStep = 'splash' | OnboardingSlideId;

export const onboardingFlowCopy = {
	carousel: {
		skip: 'Bỏ qua',
		next: 'Tiếp tục',
		finish: 'Bắt đầu',
		previous: 'Quay lại',
		sectionLabel: 'Giới thiệu NomoGreen',
		stepLabel: (current: number, total: number) => `Trang ${current}/${total}`,
	},
	phoneLogin: {
		title: 'Đăng nhập bằng số điện thoại',
		phoneHint: 'Nhập số điện thoại để nhận mã xác thực. Chỉ dùng để bảo vệ tài khoản.',
		phoneLabel: 'Số điện thoại',
		phonePlaceholder: '912 345 678',
		requestOtp: 'Nhận mã xác thực',
		requestingOtp: 'Đang gửi mã…',
		otpTitle: 'Nhập mã xác thực',
		otpHint: (phone: string) => `Nhập 6 chữ số đã gửi tới số +84 ${phone}.`,
		otpLabel: 'Mã xác thực OTP',
		verify: 'Xác nhận và đăng nhập',
		verifying: 'Đang xác nhận…',
		changePhone: 'Đổi số điện thoại',
		phoneRequired: 'Vui lòng nhập số điện thoại.',
		phoneInvalid: 'Số điện thoại chưa hợp lệ (9–10 chữ số).',
		otpRequired: 'Vui lòng nhập đủ 6 chữ số.',
		resendLabel: 'Gửi lại mã',
		demoNote: 'Bản minh họa: không gửi SMS thật.',
	},
	startChoice: {
		title: 'Cô muốn bắt đầu thế nào?',
		subtitle: 'Có thể khai báo sau, dùng ngay các tiện ích cơ bản không cần chờ.',
		options: {
			use_now: {
				title: 'Dùng ngay',
				description: 'Hỏi AI, chụp ảnh chẩn đoán và đọc nhãn ngay; khai báo trang trại sau.',
				cta: 'Dùng ngay',
			},
			declare_farm: {
				title: 'Khai báo trang trại',
				description: 'Khoảng 2 phút, 5 bước ngắn có thể bỏ qua để AI tư vấn chính xác hơn.',
				cta: 'Khai báo trang trại',
			},
		},
	},
	location: {
		title: 'Trang trại của cô ở đâu?',
		subtitle: 'Chỉ cần Tỉnh/Thành phố và Xã/Phường. Không lưu địa chỉ chi tiết.',
		provinceLabel: 'Tỉnh/Thành phố',
		communeLabel: 'Xã/Phường',
		provincePlaceholder: 'Chọn Tỉnh/Thành phố',
		communePlaceholder: 'Chọn Xã/Phường',
		useGps: 'Dùng vị trí hiện tại',
		requestingGps: 'Đang lấy vị trí…',
		retryGps: 'Thử lại vị trí',
		gpsDenied: 'Chưa có quyền vị trí. Cô có thể chọn Tỉnh/Xã thủ công.',
		gpsError: 'Không lấy được vị trí. Cô có thể chọn Tỉnh/Xã thủ công.',
		gpsUnsupported: 'Thiết bị không hỗ trợ định vị. Cô có thể chọn Tỉnh/Xã thủ công.',
		gpsGranted: 'Đã lấy vị trí hiện tại (tọa độ đã làm tròn).',
		gpsNote: 'Tọa độ chỉ lưu ở dạng làm tròn 2 chữ số thập phân.',
		roundedLabel: (lat: string, lng: string) => `Tọa độ làm tròn: ${lat}, ${lng}`,
		regionLabel: (region: string) => `Vùng khí hậu & mùa vụ: ${region}`,
		overrideNote: 'Có thể ghi đè vùng khí hậu ở cấp xã nếu cần.',
		overrideLabel: 'Ghi đè vùng ở cấp xã',
		provinceRequired: 'Vui lòng chọn Tỉnh/Thành phố.',
		communeRequired: 'Vui lòng chọn Xã/Phường.',
	},
	productionType: {
		title: 'Mô hình sản xuất của gia đình',
		subtitle: 'Chọn nhiều nếu hộ có cả vườn, chuồng và ao.',
		modeLabel: (mode: string) => `Chế độ gợi ý: ${mode}`,
		modes: {
			crop: 'Chỉ trồng trọt',
			herd: 'Chỉ chăn nuôi',
			pond: 'Chỉ thủy sản',
			mixed: 'Mô hình VAC / nhiều lĩnh vực',
		},
		empty: 'Chọn ít nhất một mô hình hoặc bỏ qua bước này.',
		required: 'Vui lòng chọn ít nhất một loại hình.',
	},
	species: {
		title: 'Cây trồng, vật nuôi đang có',
		subtitle: 'Chọn nhanh theo vùng hoặc tìm kiếm. Chưa biết có thể bỏ qua.',
		searchLabel: 'Tìm cây trồng, vật nuôi',
		searchPlaceholder: 'Tìm theo tên…',
		captureLabel: 'Chụp ảnh để AI nhận diện',
		customLabel: 'Cây/con khác',
		customPlaceholder: 'Nhập tên cây hoặc con vật',
		addCustom: 'Thêm tên khác',
		customRequired: 'Vui lòng nhập tên cây hoặc con vật.',
		retryLabel: 'Thử lại',
		skip: 'Để sau',
		empty: 'Chưa có gợi ý phù hợp. Cô có thể nhập tên khác.',
		selectedLabel: (count: number) => `Đã chọn ${count} loại`,
		loading: 'Đang tải danh sách theo vùng…',
		required: 'Vui lòng chọn ít nhất một cây/con để tiếp tục.',
	},
	detail: {
		title: 'Chi tiết từng loại',
		progressLabel: (current: number, total: number) => `Mục ${current}/${total}`,
		crop: {
			areaLabel: 'Diện tích',
			plantCountLabel: 'Số gốc / số cây',
			startDateLabel: 'Ngày gieo trồng',
			stageLabel: 'Giai đoạn',
			stagePlaceholder: 'Chọn giai đoạn',
			noteLabel: 'Ghi chú',
			notePlaceholder: 'Giống, cách trồng, điều cần lưu ý…',
			areaRequired: 'Vui lòng nhập diện tích.',
			startDateRequired: 'Vui lòng chọn ngày gieo trồng.',
		},
		herd: {
			purposeLabel: 'Mục đích nuôi',
			headCountLabel: 'Số con',
			startDateLabel: 'Ngày nhập đàn / bắt đầu nuôi',
			ageDaysLabel: 'Ngày tuổi hiện tại',
			ageDaysHint: 'Để trống nếu mới nhập hoặc chưa rõ; hệ thống tự tăng theo ngày.',
			vaccinatedLabel: 'Đã tiêm vắc-xin phòng bệnh',
			vaccineNoteLabel: 'Vắc-xin đã tiêm (nếu có)',
			vaccineNotePlaceholder: 'Ví dụ: Newcastle, Gumboro…',
			headCountRequired: 'Vui lòng nhập số con.',
			startDateRequired: 'Vui lòng chọn ngày bắt đầu nuôi.',
			purposes: [
				{ value: 'meat', label: 'Thịt' },
				{ value: 'eggs', label: 'Trứng' },
				{ value: 'milk', label: 'Sữa' },
				{ value: 'breed', label: 'Giống' },
			] as const,
		},
		pond: {
			pondTypeLabel: 'Loại ao/bể',
			areaLabel: 'Diện tích mặt nước',
			depthLabel: 'Độ sâu nước trung bình',
			aeratedLabel: 'Có sục khí',
			stockingSpeciesLabel: 'Loài thả',
			stockingSpeciesPlaceholder: 'Chọn loài',
			stockingDateLabel: 'Ngày thả giống',
			stockingCountLabel: 'Số lượng giống',
			fingerlingSizeLabel: 'Cỡ giống',
			fingerlingSizePlaceholder: 'Ví dụ: 3–5 cm, 200 con/kg',
			volumeLabel: (value: string) => `Thể tích nước ước tính: ${value} m³`,
			areaRequired: 'Vui lòng nhập diện tích mặt nước.',
			depthRequired: 'Vui lòng nhập độ sâu nước.',
			stockingDateRequired: 'Vui lòng chọn ngày thả giống.',
		},
	},
	goal: {
		title: 'Mục tiêu của gia đình',
		subtitle: 'Chọn nhiều mục tiêu để NomoGreen ưu tiên gợi ý phù hợp.',
		options: [
			{ value: 'family_food', label: 'Thực phẩm sạch cho gia đình' },
			{ value: 'tet_sale', label: 'Bán dịp Tết' },
			{ value: 'market_sale', label: 'Bán ra thị trường' },
			{ value: 'organic', label: 'Canh tác hữu cơ' },
			{ value: 'productivity', label: 'Tăng năng suất' },
			{ value: 'learn', label: 'Học cách trồng, nuôi' },
		] as const,
		organicNote:
			'Chọn “Canh tác hữu cơ” chỉ giúp ưu tiên biện pháp sinh học, không phải chứng nhận hữu cơ.',
	},
	sensitiveGroup: {
		title: 'Người cần chú ý trong nhà',
		subtitle: 'Dùng để siết cảnh báo và tách ngày chờ an toàn cho nhóm nhạy cảm.',
		options: [
			{ value: 'children', label: 'Có trẻ nhỏ', description: 'Ví dụ: bé Na 2 tuổi' },
			{ value: 'elderly', label: 'Có người cao tuổi', description: 'Ví dụ: bà nội 78 tuổi' },
			{
				value: 'pregnant',
				label: 'Có phụ nữ mang thai',
				description: 'Cảnh báo chặt hơn khi dùng hóa chất',
			},
		] as const,
		empty: 'Không có người cần chú ý đặc biệt.',
	},
	complete: {
		title: (farmName: string) => `Trang trại ${farmName} đã sẵn sàng`,
		subtitle: 'Lịch chăm sóc 30 ngày đầu đã được tạo cho các đơn vị có quy trình mẫu đã duyệt.',
		locationFallback: 'Chưa chọn vị trí',
		tasksTitle: 'Việc AI đã tạo trong 30 ngày đầu',
		tasksEmpty: 'Chưa có lịch mẫu — cô có thể bổ sung khi dùng Trang trại.',
		viewSchedule: 'Xem lịch chăm sóc',
		goHome: 'Về Trang chủ',
		loading: 'Đang hoàn tất khai báo…',
		note: 'Chỉ tạo lịch cho đơn vị có quy trình mẫu đã duyệt của vùng.',
	},
} as const;

export const productionTypeOptions = [
	{
		value: 'garden',
		label: 'Vườn sau nhà',
		description: 'Vườn quanh nhà, quy mô nhỏ',
		icon: 'nha-vuon',
		domains: ['crop'],
	},
	{
		value: 'balcony',
		label: 'Ban công/sân thượng',
		description: 'Rau sạch tại nhà phố',
		icon: 'nha-vuon',
		domains: ['crop'],
	},
	{
		value: 'field',
		label: 'Ruộng/rẫy',
		description: 'Luống, rẫy ngoài đồng',
		icon: 'trong-trot',
		domains: ['crop'],
	},
	{
		value: 'greenhouse',
		label: 'Nhà màng',
		description: 'Sản xuất trong nhà màng',
		icon: 'trong-trot',
		domains: ['crop'],
	},
	{
		value: 'livestock',
		label: 'Chăn nuôi',
		description: 'Gia cầm, gia súc, chăn thả',
		icon: 'ga',
		domains: ['herd'],
	},
	{
		value: 'pond',
		label: 'Ao, bể nuôi cá',
		description: 'Ao cá, bể bạt, bể xi măng',
		icon: 'ao-nuoc',
		domains: ['pond'],
	},
] as const satisfies readonly ProductionTypeOption[];

export const cropStageOptions = [
	{ value: 'seedling', label: 'Mới trồng / cây con' },
	{ value: 'vegetative', label: 'Sinh trưởng' },
	{ value: 'flowering', label: 'Ra hoa / đậu quả' },
	{ value: 'fruiting', label: 'Sắp thu hoạch' },
] as const;

export const pondTypeOptions = [
	{ value: 'earth', label: 'Ao đất' },
	{ value: 'liner', label: 'Bể bạt' },
	{ value: 'concrete', label: 'Bể xi măng' },
	{ value: 'cage', label: 'Lồng/bè' },
] as const;

export const defaultSpeciesOptions: SpeciesOption[] = [
	{ value: 'cai_ngot', label: 'Cải ngọt', description: 'Rau ăn lá · phổ biến', domain: 'crop' },
	{ value: 'cai_xanh', label: 'Cải xanh', description: 'Rau ăn lá', domain: 'crop' },
	{ value: 'cai_be', label: 'Cải bẹ', description: 'Rau ăn lá', domain: 'crop' },
	{ value: 'ca_chua', label: 'Cà chua', description: 'Rau ăn quả', domain: 'crop' },
	{ value: 'dua_leo', label: 'Dưa leo', description: 'Rau ăn quả', domain: 'crop' },
	{ value: 'rau_muong', label: 'Rau muống', description: 'Rau ăn lá', domain: 'crop' },
	{ value: 'xa_lach', label: 'Xà lách', description: 'Rau ăn lá', domain: 'crop' },
	{ value: 'ot', label: 'Ớt', description: 'Cây gia vị', domain: 'crop' },
	{ value: 'bap_cai', label: 'Bắp cải', description: 'Rau ăn lá', domain: 'crop' },
	{ value: 'ga_ta', label: 'Gà ta', description: 'Gia cầm · thịt/trứng', domain: 'herd' },
	{ value: 'vit', label: 'Vịt', description: 'Gia cầm', domain: 'herd' },
	{ value: 'lon', label: 'Lợn', description: 'Gia súc (mở R2)', domain: 'herd' },
	{ value: 'ca_ro_phi', label: 'Cá rô phi', description: 'Thủy sản', domain: 'pond' },
	{ value: 'ca_tram_co', label: 'Cá trắm cỏ', description: 'Thủy sản', domain: 'pond' },
];
