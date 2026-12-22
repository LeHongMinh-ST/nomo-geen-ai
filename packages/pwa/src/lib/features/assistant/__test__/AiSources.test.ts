import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import AiSources from '../components/AiSources.svelte';

describe('AiSources', () => {
	it('hiển thị tiêu đề nguồn, gộp chunk cùng tài liệu và không lộ mã đoạn kỹ thuật', () => {
		const { getByText, getAllByRole, queryByText } = render(AiSources, {
			props: {
				sources: [
					{
						title: 'Phòng trừ sâu tơ trên cải ngọt',
						subtitle: 'Phiên bản 2 · Cấp xã 00004 · Cập nhật 19/12/2026',
						chunkId: 'chunk-commune',
						version: 2,
						knowledgeItemId: 'kb-1',
					},
					{
						title: 'Phòng trừ sâu tơ trên cải ngọt',
						subtitle: 'Phiên bản 2 · Cấp xã 00004 · Cập nhật 19/12/2026',
						chunkId: 'chunk-commune-2',
						version: 2,
						knowledgeItemId: 'kb-1',
					},
				],
			},
		});

		expect(getByText('Nguồn tham khảo')).toBeTruthy();
		expect(getByText('Phòng trừ sâu tơ trên cải ngọt')).toBeTruthy();
		expect(getByText('Phiên bản 2 · Cấp xã 00004 · Cập nhật 19/12/2026')).toBeTruthy();
		expect(queryByText(/Mã đoạn/)).toBeNull();
		const items = getAllByRole('listitem');
		expect(items).toHaveLength(1);
		expect(items[0]?.getAttribute('data-chunk-id')).toBe('chunk-commune chunk-commune-2');
	});

	it('render nguồn có link ngoài, gộp theo tài liệu khác nhau và không bịa nguồn khi rỗng', () => {
		const withLink = render(AiSources, {
			props: {
				sources: [
					{
						title: 'Tài liệu IPM',
						subtitle: 'Phiên bản 1 · Toàn quốc · Cập nhật 18/12/2026',
						url: 'https://example.test/ipm',
					},
					{
						title: 'Sổ tay VietGAP',
						subtitle: 'Phiên bản 1 · Toàn quốc · Cập nhật 18/12/2026',
						url: 'https://example.test/vietgap',
					},
				],
			},
		});
		expect(withLink.getByText('2 nguồn')).toBeTruthy();
		const link = withLink.getByRole('link', { name: /Tài liệu IPM/ });
		expect(link.getAttribute('href')).toBe('https://example.test/ipm');
		withLink.unmount();

		const empty = render(AiSources, { props: { sources: [] } });
		expect(empty.queryByText('Nguồn tham khảo')).toBeNull();
	});

	it('thu gọn khi quá 2 nguồn, bấm để xem đủ', async () => {
		const sources = ['A (phần 2/3)', 'B', 'C'].map((title) => ({ title, knowledgeItemId: title }));
		const { getAllByRole, getByRole } = render(AiSources, { props: { sources } });
		expect(getAllByRole('listitem')).toHaveLength(2);
		expect(getAllByRole('listitem')[0]?.textContent).toMatch(/A \(phần 2\/3\)/);
		await fireEvent.click(getByRole('button', { name: 'Xem thêm 1 nguồn' }));
		expect(getAllByRole('listitem')).toHaveLength(3);
	});
});
