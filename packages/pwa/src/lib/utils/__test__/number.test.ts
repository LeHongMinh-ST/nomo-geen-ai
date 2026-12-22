import { describe, expect, it } from 'vitest';
import { parseVietnameseNumber, toNumberInput } from '../number';

describe('parseVietnameseNumber', () => {
	it.each([
		['1.000', 1000],
		['1.500,5', 1500.5],
		['1.234.567', 1234567],
		['1,000', 1000],
		['12,5', 12.5],
		['12.5', 12.5],
		['0.125', 0.125],
		[' 180 ', 180],
		['-5', -5],
	])('đọc %s thành %d', (raw, expected) => {
		expect(parseVietnameseNumber(raw)).toBe(expected);
	});

	it.each(['', 'abc', '1.00.0', '1,5,5'])('từ chối "%s"', (raw) => {
		expect(parseVietnameseNumber(raw)).toBeNaN();
	});

	it('giá trị điền sẵn đọc lại không đổi', () => {
		for (const value of [120, 1000, 12.5, 1.125, 1500.25]) {
			expect(parseVietnameseNumber(toNumberInput(value))).toBe(value);
		}
	});
});
