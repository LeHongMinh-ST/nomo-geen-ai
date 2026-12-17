import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import FoodSafetyItemRow from '../components/FoodSafetyItemRow.svelte';
import FoodSafetyOverview from '../components/FoodSafetyOverview.svelte';
import SafetyStatusBadge from '../components/SafetyStatusBadge.svelte';
import SafetyWindowCard from '../components/SafetyWindowCard.svelte';
import SafetyWindowDetail from '../components/SafetyWindowDetail.svelte';
import type { FoodSafetyItem, SafetyWindowData } from '../types';

const windowData: SafetyWindowData = {
	targetName: 'Dưa leo · Giàn 2',
	productName: 'Emaben 2.0EC',
	activeIngredient: 'Emamectin benzoate',
	dose: '10 ml/bình 16 lít',
	lastUsedAt: '12/12 17:30',
	safeAt: '18/12 17:30',
	remainingDays: 3,
	totalDays: 6,
	sensitiveGroups: ['Trẻ nhỏ'],
	sensitiveSafeAt: '20/12 17:30',
};

const items: FoodSafetyItem[] = [
	{
		id: '1',
		name: 'Cải ngọt',
		subtitle: 'Luống 2',
		status: 'safe',
		detail: 'Đã qua 7 ngày cách ly',
	},
	{ id: '2', name: 'Dưa leo', subtitle: 'Giàn 2', status: 'waiting', safeAt: '18/12' },
	{
		id: '3',
		name: 'Rau muống',
		subtitle: 'Luống 4',
		status: 'caution',
		detail: 'Nên đợi thêm 2 ngày',
	},
	{
		id: '4',
		name: 'Trứng gà',
		subtitle: 'Đàn đang ngưng thuốc',
		status: 'forbidden',
		detail: 'Không nên dùng',
	},
];

describe('SafetyStatusBadge & FoodSafetyItemRow', () => {
	it('SafetyStatusBadge có đủ 4 mức kèm chữ và icon', () => {
		for (const [status, label] of [
			['safe', 'An toàn'],
			['waiting', 'Chờ đủ ngày'],
			['caution', 'Cần chú ý'],
			['forbidden', 'Không được dùng'],
		] as const) {
			const { getByText, container, unmount } = render(SafetyStatusBadge, {
				props: { status },
			});
			expect(getByText(label)).toBeTruthy();
			expect(container.querySelector('svg')).toBeTruthy();
			unmount();
		}
	});

	it('FoodSafetyItemRow hiển thị trạng thái, ngày an toàn và phát onselect', async () => {
		const onselect = vi.fn();
		const { getByText, getByRole } = render(FoodSafetyItemRow, {
			props: { item: items[1], onselect },
		});
		expect(getByText('Dưa leo')).toBeTruthy();
		expect(getByText('Chờ đủ ngày')).toBeTruthy();
		expect(getByText('Ngày an toàn sớm nhất: 18/12')).toBeTruthy();
		await fireEvent.click(getByRole('button'));
		expect(onselect).toHaveBeenCalledWith(items[1]);
	});

	it('FoodSafetyItemRow không có callback thì không phải nút', () => {
		const { queryByRole } = render(FoodSafetyItemRow, {
			props: { item: items[0] },
		});
		expect(queryByRole('button')).toBeNull();
	});
});

describe('FoodSafetyOverview', () => {
	it('tóm tắt 4 mức, nhóm theo trạng thái và chọn mục', async () => {
		const onselect = vi.fn();
		const { getByText, getByRole, getAllByText } = render(FoodSafetyOverview, {
			props: { items, onselect },
		});
		expect(getAllByText('An toàn').length).toBeGreaterThan(0);
		expect(getByText('Đang chờ đủ ngày cách ly / ngưng thuốc')).toBeTruthy();
		expect(getAllByText('Không được dùng').length).toBeGreaterThan(0);
		expect(getByText('Cải ngọt')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: /Rau muống/ }));
		expect(onselect).toHaveBeenCalledWith(items[2]);
	});

	it('có trạng thái loading, lỗi/thử lại và rỗng', async () => {
		const onRetry = vi.fn();
		const { getByText, queryByText, rerender, getByRole } = render(FoodSafetyOverview, {
			props: { loading: true },
		});
		expect(getByText('Đang tải trung tâm an toàn thực phẩm…')).toBeTruthy();

		await rerender({ loading: false, error: 'Mất mạng', onRetry });
		expect(getByText('Chưa tải được trung tâm an toàn thực phẩm')).toBeTruthy();
		expect(getByText('Mất mạng')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();

		await rerender({ error: undefined, items: [], onRetry: undefined });
		expect(queryByText('Chưa có dữ liệu an toàn thực phẩm')).toBeTruthy();
	});
});

describe('SafetyWindowCard', () => {
	it('hiển thị hoạt chất, liều, ngày giờ dùng cuối, ngày an toàn và nhóm nhạy cảm', async () => {
		const onOpenDetail = vi.fn();
		const { getByText, getAllByText, getByRole } = render(SafetyWindowCard, {
			props: { data: windowData, onOpenDetail },
		});
		expect(getByText('Dưa leo · Giàn 2')).toBeTruthy();
		expect(getAllByText(/Emaben 2\.0EC/).length).toBeGreaterThan(0);
		expect(getByText(/Emamectin benzoate/)).toBeTruthy();
		expect(getByText(/10 ml\/bình 16 lít/)).toBeTruthy();
		expect(getByText(/12\/12 17:30/)).toBeTruthy();
		expect(getAllByText(/18\/12 17:30/).length).toBeGreaterThan(0);
		expect(getByText(/Trẻ nhỏ dùng từ 20\/12 17:30/)).toBeTruthy();
		expect(getByText('3')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Xem chi tiết' }));
		expect(onOpenDetail).toHaveBeenCalledOnce();
	});

	it('không hiện nút khi thiếu callback và có loading/lỗi/rỗng', async () => {
		const onRetry = vi.fn();
		const { getByText, getByRole, queryByRole, rerender } = render(SafetyWindowCard, {
			props: { loading: true },
		});
		expect(getByText('Đang tải cửa sổ an toàn…')).toBeTruthy();

		await rerender({ loading: false, error: 'Lỗi mạng', onRetry });
		expect(getByText('Chưa tải được cửa sổ an toàn')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();

		await rerender({ error: undefined, data: null, onRetry: undefined });
		expect(getByText('Chưa có cửa sổ an toàn')).toBeTruthy();
		expect(queryByRole('button')).toBeNull();
	});
});

describe('SafetyWindowDetail', () => {
	it('tách người lớn/nhóm nhạy cảm, giải thích rửa/nấu và nhắc khi hết cách ly', async () => {
		const onRemind = vi.fn();
		const { getByText, getByRole } = render(SafetyWindowDetail, {
			props: { data: windowData, onRemind },
		});
		expect(getByText('Người lớn dùng được từ 18/12 17:30')).toBeTruthy();
		expect(getByText('Trẻ nhỏ dùng từ 20/12 17:30')).toBeTruthy();
		expect(getByText(/Rửa, ngâm hay nấu chín/)).toBeTruthy();
		expect(getByText(/không loại bỏ hết thuốc/)).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Nhắc khi hết cách ly' }));
		expect(onRemind).toHaveBeenCalledOnce();
	});

	it('hiển thị đã đặt nhắc, loading, lỗi và rỗng', async () => {
		const onRetry = vi.fn();
		const { getByText, getAllByText, getByRole, queryByRole, rerender } = render(
			SafetyWindowDetail,
			{
				props: { data: { ...windowData, remainingDays: 0 }, reminderSet: true, onRemind: vi.fn() },
			},
		);
		expect(getAllByText('Đã đặt nhắc khi hết cách ly').length).toBeGreaterThan(0);
		expect(queryByRole('button', { name: 'Nhắc khi hết cách ly' })).toBeNull();

		await rerender({ loading: true });
		expect(getByText('Đang tải cửa sổ an toàn…')).toBeTruthy();

		await rerender({ loading: false, error: 'Lỗi mạng', onRetry });
		expect(getByText('Lỗi mạng')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();
	});
});
