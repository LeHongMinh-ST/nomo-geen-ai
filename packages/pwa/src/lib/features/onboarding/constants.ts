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
