import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import CaptureStatusBanner from '../components/CaptureStatusBanner.svelte';
import OfflineCaptureQueue from '../components/OfflineCaptureQueue.svelte';

describe('CaptureStatusBanner', () => {
	it('hiển thị trạng thái chưa lưu — chờ mạng kèm thử lại/hủy', async () => {
		const onRetry = vi.fn();
		const oncancel = vi.fn();
		const { getByText, getByRole } = render(CaptureStatusBanner, {
			props: { status: 'offline', onRetry, oncancel },
		});

		expect(getByText('Chưa lưu — đang chờ mạng')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		await fireEvent.click(getByRole('button', { name: 'Hủy' }));
		expect(onRetry).toHaveBeenCalledOnce();
		expect(oncancel).toHaveBeenCalledOnce();
	});

	it('hiển thị trạng thái đã lưu kèm xem lịch chăm sóc/hoàn tác', async () => {
		const onViewSchedule = vi.fn();
		const onUndo = vi.fn();
		const { getByText, getByRole } = render(CaptureStatusBanner, {
			props: { status: 'saved', onViewSchedule, onUndo },
		});

		expect(getByText('Đã lưu')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Xem lịch chăm sóc' }));
		await fireEvent.click(getByRole('button', { name: 'Hoàn tác' }));
		expect(onViewSchedule).toHaveBeenCalledOnce();
		expect(onUndo).toHaveBeenCalledOnce();
	});
});

describe('OfflineCaptureQueue', () => {
	it('hiển thị đủ trạng thái và hành động thử lại/hủy/xem lịch/hoàn tác', async () => {
		const onRetry = vi.fn();
		const onDiscard = vi.fn();
		const onViewSchedule = vi.fn();
		const onUndo = vi.fn();
		const { getByText, getAllByRole } = render(OfflineCaptureQueue, {
			props: {
				items: [
					{ id: 'q1', label: 'Ghi âm cho gà ăn', status: 'pending' },
					{ id: 'q2', label: 'Ghi âm tưới cải', status: 'transcribed' },
					{ id: 'q3', label: 'Nhật ký bón phân', status: 'saved' },
					{ id: 'q4', label: 'Ảnh chẩn đoán', status: 'failed' },
				],
				onRetry,
				onDiscard,
				onViewSchedule,
				onUndo,
			},
		});

		expect(getByText('Chờ mạng')).toBeTruthy();
		expect(getByText('Đã nhận diện giọng nói')).toBeTruthy();
		expect(getByText('Đã lưu')).toBeTruthy();
		expect(getByText('Lỗi đồng bộ')).toBeTruthy();

		await fireEvent.click(getAllByRole('button', { name: 'Hoàn tác' })[0]);
		await fireEvent.click(getAllByRole('button', { name: 'Xem lịch chăm sóc' })[0]);
		const retryButtons = getAllByRole('button', { name: 'Thử lại' });
		expect(retryButtons).toHaveLength(2);
		await fireEvent.click(retryButtons[0]);
		await fireEvent.click(retryButtons[1]);
		await fireEvent.click(getAllByRole('button', { name: 'Hủy' })[0]);
		expect(onUndo).toHaveBeenCalledWith('q3');
		expect(onViewSchedule).toHaveBeenCalled();
		expect(onRetry).toHaveBeenNthCalledWith(1, 'q1');
		expect(onRetry).toHaveBeenNthCalledWith(2, 'q4');
		expect(onDiscard).toHaveBeenCalled();
	});
});
