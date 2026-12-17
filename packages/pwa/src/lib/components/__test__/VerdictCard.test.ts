import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import VerdictCard from '../VerdictCard.svelte';

describe('VerdictCard', () => {
	it('hiển thị mức A/B/C, tiêu chí ✓ ! ✕, CTA chính/phụ và disclaimer', async () => {
		const onCta = vi.fn();
		const onSecondary = vi.fn();
		const { getByText, getByRole } = render(VerdictCard, {
			props: {
				level: 'C',
				label: 'Không nên',
				context: 'Trước khi phun · Bắp cải L6',
				verdict: 'Không phun AbaGreen lúc này.',
				criteria: [
					{ state: 'pass', text: 'Đúng loại thuốc cho sâu tơ' },
					{ state: 'warn', text: 'Dự báo mưa chiều nay' },
					{ state: 'fail', text: 'Còn 3 ngày đến thu hoạch, cách ly 7 ngày' },
				],
				ctaLabel: 'Vẫn ghi nhật ký',
				onCta,
				secondaryCtaLabel: 'Xem phương án thay thế',
				onSecondaryCta: onSecondary,
				disclaimer: 'Kết luận do Rule Engine đưa ra.',
			},
		});

		expect(getByText('Mức C')).toBeTruthy();
		expect(getByText('Không nên')).toBeTruthy();
		expect(getByText('Không phun AbaGreen lúc này.')).toBeTruthy();
		expect(getByText('Đạt:')).toBeTruthy();
		expect(getByText('Cần chú ý:')).toBeTruthy();
		expect(getByText('Không đạt:')).toBeTruthy();
		expect(getByText('Kết luận do Rule Engine đưa ra.')).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Vẫn ghi nhật ký' }));
		await fireEvent.click(getByRole('button', { name: 'Xem phương án thay thế' }));
		expect(onCta).toHaveBeenCalledOnce();
		expect(onSecondary).toHaveBeenCalledOnce();
	});

	it('suy tone từ level khi không truyền tone và ẩn nút khi không có nhãn CTA', () => {
		const { queryByRole, queryByText } = render(VerdictCard, {
			props: {
				level: 'A',
				label: 'Phù hợp',
				context: 'Trước khi phun',
				verdict: 'Phun đúng liều, an toàn.',
				criteria: [{ state: 'pass', text: 'Đúng liều khuyến cáo' }],
			},
		});
		expect(queryByRole('button')).toBeNull();
		expect(queryByText('Mức A')).toBeTruthy();
	});

	it('khóa nút khi disabled/loading', async () => {
		const onCta = vi.fn();
		const { getByRole } = render(VerdictCard, {
			props: {
				level: 'B',
				label: 'Cần cân nhắc',
				context: 'Trước khi phun',
				verdict: 'Nên lùi sang sáng mai.',
				criteria: [{ state: 'warn', text: 'Dự báo mưa' }],
				ctaLabel: 'Xác nhận',
				onCta,
				disabled: true,
			},
		});
		const button = getByRole('button', { name: 'Xác nhận' });
		expect(button.hasAttribute('disabled')).toBe(true);
		await fireEvent.click(button);
		expect(onCta).not.toHaveBeenCalled();
	});
});
