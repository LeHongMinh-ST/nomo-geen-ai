import { render } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import HealthScoreGauge from '../HealthScoreGauge.svelte';

describe('HealthScoreGauge', () => {
	it('hiển thị điểm, nhãn truy cập, nguồn và kích thước nhỏ', () => {
		const { getByRole, getByText } = render(HealthScoreGauge, {
			props: {
				score: 82,
				label: 'Điểm sức khỏe trang trại',
				source: 'Tổng hợp từ nhật ký',
				size: 'sm',
			},
		});
		expect(getByRole('img', { name: /Điểm sức khỏe trang trại: 82 \/ 100 trên 100/ })).toBeTruthy();
		expect(getByText('82')).toBeTruthy();
		expect(getByText('Tổng hợp từ nhật ký')).toBeTruthy();
	});
});
