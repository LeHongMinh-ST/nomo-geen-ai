import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import ContextBanner from '../components/ContextBanner.svelte';
import InstallAppCard from '../components/InstallAppCard.svelte';
import InstallAppSheet from '../components/InstallAppSheet.svelte';
import OfflineBanner from '../components/OfflineBanner.svelte';
import SyncQueueSheet from '../components/SyncQueueSheet.svelte';
import UpdateAvailableBanner from '../components/UpdateAvailableBanner.svelte';
import type { SyncQueueEntry } from '../types';

const queue: SyncQueueEntry[] = [
	{
		id: 'q1',
		title: 'Ghi âm: cho gà ăn 3 kg cám',
		kind: 'voice',
		status: 'pending',
		subtitle: 'Chờ nhận diện giọng nói',
	},
	{
		id: 'q2',
		title: 'Nhật ký tưới cải',
		kind: 'log',
		status: 'failed',
		error: 'Lỗi mạng',
	},
	{
		id: 'q3',
		title: 'Ảnh chẩn đoán lá cải',
		kind: 'image',
		status: 'synced',
	},
];

describe('OfflineBanner', () => {
	it('ẩn khi online không có hàng chờ, hiện offline và đồng bộ khi pending', async () => {
		const onRetry = vi.fn();
		const onOpenQueue = vi.fn();
		const { queryByText, rerender, getByRole, getByText } = render(OfflineBanner, {
			props: { onRetry, onOpenQueue },
		});
		expect(queryByText('Đang offline')).toBeNull();

		await rerender({ offline: true, pendingCount: 2, lastSyncedLabel: '07:00' });
		expect(getByRole('status')).toBeTruthy();
		expect(getByText('Đang offline')).toBeTruthy();
		expect(getByText(/2 thao tác đang chờ mạng/)).toBeTruthy();
		expect(getByText(/Đồng bộ lần cuối: 07:00/)).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();
		await fireEvent.click(getByRole('button', { name: 'Xem hàng đợi' }));
		expect(onOpenQueue).toHaveBeenCalledOnce();

		await rerender({ offline: false, pendingCount: 1 });
		expect(getByText('Đang đồng bộ dữ liệu')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Xem hàng đợi' }));
		expect(onOpenQueue).toHaveBeenCalledTimes(2);
	});
});

describe('SyncQueueSheet', () => {
	it('hiển thị trạng thái mục, thử lại, bỏ mục và đồng bộ tất cả', async () => {
		const onRetry = vi.fn();
		const onDiscard = vi.fn();
		const onSyncAll = vi.fn();
		const { getByText, getByRole, getAllByRole } = render(SyncQueueSheet, {
			props: {
				open: true,
				items: queue,
				onRetry,
				onDiscard,
				onSyncAll,
			},
		});
		expect(getByText('Hàng đợi đồng bộ')).toBeTruthy();
		expect(getByText('Chờ mạng')).toBeTruthy();
		expect(getByText('Lỗi đồng bộ')).toBeTruthy();
		expect(getByText('Đã đồng bộ')).toBeTruthy();

		expect(getByText('Chờ nhận diện giọng nói')).toBeTruthy();

		await fireEvent.click(getAllByRole('button', { name: 'Thử lại' })[0]);
		expect(onRetry).toHaveBeenCalledWith('q1');

		await fireEvent.click(getAllByRole('button', { name: 'Bỏ mục' })[0]);
		expect(onDiscard).toHaveBeenCalledWith('q1');

		await fireEvent.click(getByRole('button', { name: 'Đồng bộ tất cả' }));
		expect(onSyncAll).toHaveBeenCalledOnce();
	});

	it('offline chặn đồng bộ, có empty/loading/error và vô hiệu khi không callback', async () => {
		const { getByText, getByRole, rerender } = render(SyncQueueSheet, {
			props: { open: true, items: [], offline: true },
		});
		expect(getByText('Hàng đợi trống')).toBeTruthy();
		expect(getByText(/Đang offline/)).toBeTruthy();

		await rerender({ items: queue, offline: true, onSyncAll: vi.fn() });
		expect(getByRole('button', { name: 'Đồng bộ tất cả' }).hasAttribute('disabled')).toBe(true);

		await rerender({ loading: true, offline: false });
		expect(getByText('Đang tải hàng đợi…')).toBeTruthy();

		await rerender({ loading: false, error: 'Không kết nối được' });
		expect(getByText('Không kết nối được')).toBeTruthy();
	});
});

describe('InstallAppCard & InstallAppSheet', () => {
	it('card gọi cài đặt, hướng dẫn iOS và ẩn khi đã cài', async () => {
		const onInstall = vi.fn();
		const onOpenSheet = vi.fn();
		const { getByRole, getByText, queryByText, rerender } = render(InstallAppCard, {
			props: { canInstall: true, onInstall, onOpenSheet },
		});
		await fireEvent.click(getByRole('button', { name: 'Cài ứng dụng' }));
		expect(onInstall).toHaveBeenCalledOnce();
		expect(onOpenSheet).not.toHaveBeenCalled();

		await rerender({ canInstall: false, isIos: true });
		await fireEvent.click(getByRole('button', { name: 'Xem cách cài trên iPhone' }));
		expect(onOpenSheet).toHaveBeenCalledOnce();

		await rerender({ installed: true });
		expect(queryByText('Cài NomoGreen vào máy')).toBeNull();
		await rerender({ showWhenInstalled: true, installed: true });
		expect(getByText(/đã được cài trên thiết bị này/)).toBeTruthy();
	});

	it('sheet hướng dẫn iOS/Android, cài và đóng', async () => {
		const onInstall = vi.fn();
		const onDone = vi.fn();
		const { getByText, getByRole } = render(InstallAppSheet, {
			props: {
				open: true,
				isIos: true,
				canInstall: true,
				onInstall,
				onDone,
			},
		});
		expect(getByText('Cài NomoGreen vào màn hình chính')).toBeTruthy();
		expect(getByText(/Chia sẻ ở thanh trình duyệt Safari/)).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Cài ứng dụng' }));
		expect(onInstall).toHaveBeenCalledOnce();
		await fireEvent.click(getByRole('button', { name: 'Đóng' }));
		expect(onDone).toHaveBeenCalledOnce();
	});

	it('sheet android không hỗ trợ cài trực tiếp hiển thị hướng dẫn thủ công', () => {
		const { getByText, queryByRole } = render(InstallAppSheet, {
			props: { open: true, canInstall: false, isIos: false },
		});
		expect(getByText(/menu trình duyệt/)).toBeTruthy();
		expect(getByText(/chưa hỗ trợ cài trực tiếp/)).toBeTruthy();
		expect(queryByRole('button', { name: 'Cài ứng dụng' })).toBeNull();
	});
});

describe('UpdateAvailableBanner & ContextBanner', () => {
	it('cập nhật, đang cập nhật và đóng', async () => {
		const onUpdate = vi.fn();
		const onDismiss = vi.fn();
		const { queryByText, rerender, getByRole, getByText, getAllByText } = render(
			UpdateAvailableBanner,
			{
				props: { available: false, onUpdate, onDismiss },
			},
		);
		expect(queryByText('Đã có phiên bản mới')).toBeNull();

		await rerender({ available: true, versionLabel: '1.2.0' });
		expect(getByText('Đã có phiên bản mới')).toBeTruthy();
		expect(getByText(/Phiên bản 1.2.0/)).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Cập nhật ngay' }));
		expect(onUpdate).toHaveBeenCalledOnce();
		await fireEvent.click(getByRole('button', { name: 'Đóng thông báo' }));
		expect(onDismiss).toHaveBeenCalledOnce();

		await rerender({ available: true, updating: true });
		expect(getAllByText('Đang cập nhật…').length).toBeGreaterThan(0);
	});

	it('ẩn nút cập nhật và đóng khi thiếu callback', () => {
		const { queryByRole } = render(UpdateAvailableBanner, {
			props: { available: true, versionLabel: '1.2.0' },
		});
		expect(queryByRole('button', { name: 'Cập nhật ngay' })).toBeNull();
		expect(queryByRole('button', { name: 'Đóng thông báo' })).toBeNull();
	});

	it('không hiện nút đóng khi thiếu onDismiss dù dismissible', () => {
		const { queryByRole, getByRole } = render(UpdateAvailableBanner, {
			props: { available: true, dismissible: true, onUpdate: vi.fn() },
		});
		expect(getByRole('button', { name: 'Cập nhật ngay' })).toBeTruthy();
		expect(queryByRole('button', { name: 'Đóng thông báo' })).toBeNull();
	});

	it('context banner hiển thị ngữ cảnh, đổi và đóng', async () => {
		const onChange = vi.fn();
		const onDismiss = vi.fn();
		const { getByText, getByRole } = render(ContextBanner, {
			props: {
				contextName: 'Vườn nhà cô Lan',
				detail: 'Đang xem Cải ngọt L6',
				dismissible: true,
				onChange,
				onDismiss,
			},
		});
		expect(getByText('Đang tư vấn cho: Vườn nhà cô Lan')).toBeTruthy();
		expect(getByText('Đang xem Cải ngọt L6')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Đổi ngữ cảnh' }));
		expect(onChange).toHaveBeenCalledOnce();
		await fireEvent.click(getByRole('button', { name: 'Đóng thông báo' }));
		expect(onDismiss).toHaveBeenCalledOnce();
	});

	it('ẩn đổi ngữ cảnh và đóng khi thiếu callback', () => {
		const { queryByRole } = render(ContextBanner, {
			props: { contextName: 'Vườn nhà cô Lan', dismissible: true },
		});
		expect(queryByRole('button', { name: 'Đổi ngữ cảnh' })).toBeNull();
		expect(queryByRole('button', { name: 'Đóng thông báo' })).toBeNull();
	});
});
