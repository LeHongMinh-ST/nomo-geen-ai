import { describe, expect, it } from 'vitest';
import { ONBOARDING_SLIDE_COUNT, onboardingSlides, splashCopy } from '../constants';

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

	it('splash có tagline hai dòng', () => {
		expect(splashCopy.tagline).toBe('Sổ tay trồng trọt, chăn nuôi và bữa ăn gia đình');
		expect(splashCopy.taglineLines).toEqual(['Sổ tay trồng trọt, chăn nuôi', 'và bữa ăn gia đình']);
	});
});
