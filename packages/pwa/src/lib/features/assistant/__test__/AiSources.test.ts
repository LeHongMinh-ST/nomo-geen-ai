import { render } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import AiSources from '../components/AiSources.svelte';

describe('AiSources', () => {
	it('hiển thị tiêu đề nguồn, phạm vi vùng, ngày cập nhật và mã đoạn', () => {
		const { getByText, getByRole } = render(AiSources, {
			props: {
				sources: [
					{
						title: 'Phòng trừ sâu tơ trên cải ngọt',
						subtitle: 'Phiên bản 2 · Cấp xã 00004 · Cập nhật 19/12/2026',
						chunkId: 'chunk-commune',
						version: 2,
						knowledgeItemId: 'kb-1',
					},
				],
			},
		});

		expect(getByText('Nguồn tham khảo')).toBeTruthy();
		expect(getByText('Phòng trừ sâu tơ trên cải ngọt')).toBeTruthy();
		expect(getByText('Phiên bản 2 · Cấp xã 00004 · Cập nhật 19/12/2026')).toBeTruthy();
		expect(getByText('Mã đoạn: chunk-commune')).toBeTruthy();
		expect(getByRole('listitem').getAttribute('data-chunk-id')).toBe('chunk-commune');
	});

	it('render nguồn có link ngoài và không bịa nguồn khi danh sách rỗng', () => {
		const withLink = render(AiSources, {
			props: {
				sources: [
					{
						title: 'Tài liệu IPM',
						subtitle: 'Phiên bản 1 · Toàn quốc · Cập nhật 18/12/2026',
						url: 'https://example.test/ipm',
					},
				],
			},
		});
		const link = withLink.getByRole('link', { name: /Tài liệu IPM/ });
		expect(link.getAttribute('href')).toBe('https://example.test/ipm');
		withLink.unmount();

		const empty = render(AiSources, { props: { sources: [] } });
		expect(empty.queryByText('Nguồn tham khảo')).toBeNull();
	});
});
