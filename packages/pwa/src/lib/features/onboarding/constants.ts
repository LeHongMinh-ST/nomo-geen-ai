/**
 * Copy and routes for the onboarding feature (splash + 3 intro slides).
 * UI copy is Vietnamese; identifiers and comments stay English.
 */
export const ONBOARDING_SLIDE_COUNT = 3;

/** Splash auto-advances after this delay; tapping the dots advances immediately. */
export const SPLASH_ADVANCE_MS = 2000;

export const onboardingRoutes = {
	login: '/login',
} as const;

export const splashCopy = {
	logoAlt: 'NomoGreen',
	tagline: 'Trợ lý AI cho vườn, chuồng, ao và sức khỏe gia đình',
	taglineLines: ['Trợ lý AI cho vườn, chuồng, ao', 'và sức khỏe gia đình'],
	continueLabel: 'Tiếp tục',
	progressLabel: 'Tiến trình giới thiệu',
} as const;

export const onboardingCopy = {
	skip: 'Bỏ qua',
	progressLabel: (step: number) => `Màn giới thiệu ${step} trên ${ONBOARDING_SLIDE_COUNT}`,
} as const;

export const onboardingSlides = [
	{
		id: 'ai',
		title: 'Hỏi gì cũng có AI',
		body: 'Chụp ảnh lá cây, con gà, con cá hay nhãn thuốc, hoặc chỉ cần nói. NomoGreen trả lời bằng tiếng Việt dễ hiểu.',
		cta: 'Tiếp tục',
	},
	{
		id: 'safety',
		title: 'Phun đúng – Thu hoạch an toàn',
		body: 'Theo dõi cách ly thuốc trên rau, ngưng thuốc thú y trên gà, lợn. Nhắc cô khi đủ an toàn để cả nhà ăn.',
		cta: 'Tiếp tục',
	},
	{
		id: 'family',
		title: 'Rau nhà mình – Bữa ăn khỏe cả nhà',
		body: 'Gợi ý món ngon từ rau, trứng, cá nhà mình, hợp với người già và trẻ nhỏ.',
		cta: 'Bắt đầu',
	},
] as const;

export type OnboardingSlide = (typeof onboardingSlides)[number];
export type OnboardingSlideId = OnboardingSlide['id'];
export type OnboardingStep = 'splash' | OnboardingSlideId;
