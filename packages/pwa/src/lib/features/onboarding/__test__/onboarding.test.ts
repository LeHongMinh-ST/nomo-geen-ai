import { beforeEach, describe, expect, it } from 'vitest';
import { ONBOARDING_SLIDE_COUNT, onboardingSlides, splashCopy } from '../constants';
import { hasSeenOnboarding, markOnboardingSeen } from '../seen';

describe('onboarding constants', () => {
	it('có đúng 3 màn giới thiệu sau splash', () => {
		expect(ONBOARDING_SLIDE_COUNT).toBe(3);
		expect(onboardingSlides.map((slide) => slide.id)).toEqual(['ai', 'safety', 'family']);
		expect(onboardingSlides.map((slide) => slide.title)).toEqual([
			'Chụp ảnh hoặc nói câu hỏi',
			'Ghi ngày phun, nhớ ngày thu hoạch',
			'Hôm nay nấu gì cho cả nhà?',
		]);
		expect(onboardingSlides.map((slide) => slide.cta)).toEqual(['Tiếp tục', 'Tiếp tục', 'Bắt đầu']);
	});

	it('màn mở app dùng tagline mới của mock', () => {
		expect(splashCopy.tagline).toBe('Trợ lý AI cho nhà nông');
	});
});

describe('onboarding seen state', () => {
	beforeEach(() => {
		window.localStorage.clear();
	});

	it('ghi nhớ thiết bị đã hoàn tất hoặc bỏ qua onboarding', () => {
		expect(hasSeenOnboarding()).toBe(false);
		markOnboardingSeen();
		expect(hasSeenOnboarding()).toBe(true);
	});
});
