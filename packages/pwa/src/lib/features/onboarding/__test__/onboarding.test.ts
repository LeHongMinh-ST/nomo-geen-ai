import { describe, expect, it } from 'vitest';
import { ONBOARDING_SLIDE_COUNT, onboardingSlides, splashCopy } from '../constants';

describe('onboarding constants', () => {
	it('có đúng 3 màn giới thiệu sau splash', () => {
		expect(ONBOARDING_SLIDE_COUNT).toBe(3);
		expect(onboardingSlides.map((slide) => slide.id)).toEqual(['ai', 'safety', 'family']);
		expect(onboardingSlides.map((slide) => slide.title)).toEqual([
			'Hỏi gì cũng có AI',
			'Phun đúng – Thu hoạch an toàn',
			'Rau nhà mình – Bữa ăn khỏe cả nhà',
		]);
		expect(onboardingSlides.map((slide) => slide.cta)).toEqual(['Tiếp tục', 'Tiếp tục', 'Bắt đầu']);
	});

	it('splash có tagline hai dòng theo mock', () => {
		expect(splashCopy.tagline).toBe('Trợ lý AI cho vườn, chuồng, ao và sức khỏe gia đình');
		expect(splashCopy.taglineLines).toEqual([
			'Trợ lý AI cho vườn, chuồng, ao',
			'và sức khỏe gia đình',
		]);
	});
});
