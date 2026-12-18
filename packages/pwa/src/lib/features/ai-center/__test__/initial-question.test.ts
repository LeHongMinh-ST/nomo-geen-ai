import { describe, expect, it } from 'vitest';
import { initialQuestionFromSearch } from '../initial-question';

describe('AI Center initial question', () => {
	it('reads and decodes the Home AI entry ?q= value', () => {
		expect(
			initialQuestionFromSearch('?q=S%C3%A2u%20t%C6%A1%20tr%C3%AAn%20c%E1%BA%A3i%20ng%E1%BB%8Dt'),
		).toBe('Sâu tơ trên cải ngọt');
		expect(initialQuestionFromSearch('?q=s%C3%A2u+t%C6%A1&x=1')).toBe('sâu tơ');
	});

	it('trims whitespace and ignores missing, empty or whitespace-only questions', () => {
		expect(initialQuestionFromSearch('?q=%20%20S%C3%A2u%20t%C6%A1%20%20')).toBe('Sâu tơ');
		expect(initialQuestionFromSearch('?q=')).toBe('');
		expect(initialQuestionFromSearch('?q=%20%20')).toBe('');
		expect(initialQuestionFromSearch('')).toBe('');
		expect(initialQuestionFromSearch('?other=1')).toBe('');
	});
});
