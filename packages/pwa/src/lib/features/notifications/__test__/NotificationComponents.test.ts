import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import MorningDigestCard from '../components/MorningDigestCard.svelte';
import NotificationCenter from '../components/NotificationCenter.svelte';
import NotificationFilterTabs from '../components/NotificationFilterTabs.svelte';
import NotificationItem from '../components/NotificationItem.svelte';
import NotificationPermissionPrompt from '../components/NotificationPermissionPrompt.svelte';
import QuietHoursSetting from '../components/QuietHoursSetting.svelte';
import type { NotificationEntry } from '../model';

const items: NotificationEntry[] = [
	{
		id: 'n1',
		category: 'weather',
		icon: 'mua',
		title: 'Mưa lớn chiều nay',
		body: 'Hoãn phun thuốc luống cải.',
		timeLabel: 'Hôm nay 07:00',
		unread: true,
		caseId: null,
	},
	{
		id: 'n2',
		category: 'reminder',
		icon: 'lich',
		title: 'Tưới cải ngọt',
		body: 'Tưới lúc 17:00.',
		timeLabel: 'Hôm nay 06:30',
		unread: false,
		caseId: null,
	},
];

describe('NotificationFilterTabs', () => {
	it('chọn tab, hiện đếm chưa đọc và tôn trọng disabled', async () => {
		const onselect = vi.fn();
		const { getByRole, getByText, rerender } = render(NotificationFilterTabs, {
			props: {
				tabs: [
					{ value: 'all', label: 'Mới nhất', count: 2 },
					{ value: 'weather', label: 'Thời tiết', count: 1 },
				],
				value: 'all',
				onselect,
			},
		});
		expect(getByText('2')).toBeTruthy();
		await fireEvent.click(getByRole('tab', { name: /Thời tiết/ }));
		expect(onselect).toHaveBeenCalledWith('weather');
		await rerender({ disabled: true, value: 'all' });
		await fireEvent.click(getByRole('tab', { name: /Thời tiết/ }));
		expect(onselect).toHaveBeenCalledTimes(1);
	});
});

describe('NotificationItem component', () => {
	it('mở thông báo, đánh dấu đã đọc và vô hiệu khi thiếu callback', async () => {
		const onopen = vi.fn();
		const onmarkRead = vi.fn();
		const { getByRole } = render(NotificationItem, {
			props: { item: items[0], onopen, onmarkRead },
		});
		await fireEvent.click(getByRole('button', { name: /Xem thông báo: Mưa lớn chiều nay/ }));
		expect(onopen).toHaveBeenCalledWith(items[0]);
		await fireEvent.click(getByRole('button', { name: 'Đánh dấu đã đọc' }));
		expect(onmarkRead).toHaveBeenCalledWith(items[0]);
	});

	it('không click được tiêu đề khi thiếu onopen', () => {
		const { getByRole } = render(NotificationItem, { props: { item: items[0] } });
		const titleButton = getByRole('button', { name: 'Mưa lớn chiều nay' });
		expect(titleButton.hasAttribute('disabled')).toBe(true);
	});
});

describe('NotificationCenter', () => {
	it('lọc tab, đánh dấu đã đọc hết, xóa và mở thông báo', async () => {
		const onTabChange = vi.fn();
		const onOpen = vi.fn();
		const onMarkAllRead = vi.fn();
		const onClear = vi.fn();
		const { getByRole, getByText } = render(NotificationCenter, {
			props: {
				items,
				tabs: [
					{ value: 'all', label: 'Mới nhất', count: 1 },
					{ value: 'weather', label: 'Thời tiết', count: 1 },
				],
				activeTab: 'all',
				onTabChange,
				onOpen,
				onMarkAllRead,
				onClear,
			},
		});
		expect(getByRole('region', { name: 'Trung tâm thông báo' })).toBeTruthy();
		expect(getByText('Mưa lớn chiều nay')).toBeTruthy();
		await fireEvent.click(getByRole('tab', { name: /Thời tiết/ }));
		expect(onTabChange).toHaveBeenCalledWith('weather');
		await fireEvent.click(getByRole('button', { name: 'Đọc hết' }));
		expect(onMarkAllRead).toHaveBeenCalledOnce();
		await fireEvent.click(getByRole('button', { name: 'Xóa tất cả' }));
		expect(onClear).toHaveBeenCalledOnce();
		await fireEvent.click(getByRole('button', { name: /Xem thông báo: Mưa lớn chiều nay/ }));
		expect(onOpen).toHaveBeenCalledWith(items[0]);
	});

	it('có trạng thái loading, rỗng, lỗi/thử lại, offline và disabled', async () => {
		const onRetry = vi.fn();
		const { getByText, getByRole, rerender } = render(NotificationCenter, {
			props: { loading: true },
		});
		expect(getByText('Đang tải thông báo…')).toBeTruthy();
		await rerender({ loading: false, error: 'Mất mạng', onRetry, offline: true });
		expect(getByText(/Đang offline/)).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();
		await rerender({ error: undefined, items: [] });
		expect(getByText('Chưa có thông báo')).toBeTruthy();
		await rerender({ items, disabled: true });
		expect(getByRole('button', { name: 'Đọc hết' }).hasAttribute('disabled')).toBe(true);
	});
});

describe('MorningDigestCard', () => {
	it('gộp việc, đánh dấu ưu tiên an toàn và phát callback', async () => {
		const onOpen = vi.fn();
		const onReadAloud = vi.fn();
		const onDismiss = vi.fn();
		const onViewAll = vi.fn();
		const { getByText, getByRole, getAllByText } = render(MorningDigestCard, {
			props: {
				timeLabel: '07:00',
				quietHoursRange: '22:00–06:00',
				items: [
					{
						id: 'd1',
						title: 'Bắp cải luống 6 hết cách ly',
						timeLabel: '07:30',
						tone: 'warn',
					},
				],
				onOpen,
				onReadAloud,
				onDismiss,
				onViewAll,
			},
		});
		expect(getByText('Gom nhắc việc cùng ngày · 07:00')).toBeTruthy();
		expect(getByText('Ưu tiên an toàn')).toBeTruthy();
		expect(getByText(/giờ yên lặng 22:00–06:00/)).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: /Bắp cải luống 6 hết cách ly/ }));
		expect(onOpen).toHaveBeenCalledWith(
			expect.objectContaining({ id: 'd1', title: 'Bắp cải luống 6 hết cách ly' }),
		);
		await fireEvent.click(getByRole('button', { name: /Nghe đọc/ }));
		expect(onReadAloud).toHaveBeenCalledOnce();
		await fireEvent.click(getByRole('button', { name: 'Đã xem' }));
		expect(onDismiss).toHaveBeenCalledOnce();
		await fireEvent.click(getByRole('button', { name: 'Xem tất cả thông báo' }));
		expect(onViewAll).toHaveBeenCalledOnce();
		expect(getAllByText('Bắp cải luống 6 hết cách ly').length).toBeGreaterThan(0);
	});
});

describe('QuietHoursSetting', () => {
	it('bật/tắt, chọn giờ và báo lỗi khi trùng giờ', async () => {
		const onchange = vi.fn();
		const { getByRole, getByText, queryByText, rerender } = render(QuietHoursSetting, {
			props: { enabled: true, start: '22:00', end: '06:00', onchange },
		});
		expect(getByText('Yên lặng từ 22:00 đến 06:00')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: /^Kết thúc/ }));
		await fireEvent.click(getByRole('option', { name: '22:00' }));
		expect(onchange).toHaveBeenLastCalledWith({ enabled: true, start: '22:00', end: '22:00' });
		expect(getByText('Giờ bắt đầu và kết thúc không được trùng nhau.')).toBeTruthy();

		await fireEvent.click(getByRole('switch', { name: 'Bật giờ yên lặng' }));
		expect(onchange).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }));

		await rerender({ enabled: false, start: '22:00', end: '06:00' });
		expect(queryByText('Yên lặng từ 22:00 đến 06:00')).toBeNull();
	});
});

describe('NotificationPermissionPrompt', () => {
	it('xin quyền, hiển thị granted/denied/unsupported và disable khi thiếu callback', async () => {
		const onEnable = vi.fn();
		const { getByRole, getByText, rerender } = render(NotificationPermissionPrompt, {
			props: { onEnable },
		});
		await fireEvent.click(getByRole('button', { name: 'Bật thông báo' }));
		expect(onEnable).toHaveBeenCalledOnce();

		await rerender({ state: 'granted' });
		expect(getByText('Thông báo đã được bật')).toBeTruthy();

		await rerender({ state: 'denied', onEnable });
		await fireEvent.click(getByRole('button', { name: 'Thử bật lại' }));
		expect(onEnable).toHaveBeenCalledTimes(2);

		await rerender({ state: 'unsupported' });
		expect(getByText('Thiết bị chưa hỗ trợ thông báo đẩy')).toBeTruthy();

		await rerender({ state: 'default', onEnable: undefined });
		expect(getByRole('button', { name: 'Bật thông báo' }).hasAttribute('disabled')).toBe(true);
	});
});
