import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import LogAdjustmentSheet from '../components/LogAdjustmentSheet.svelte';
import LogEntryRow from '../components/LogEntryRow.svelte';
import LogFilterBar from '../components/LogFilterBar.svelte';
import LogTimeline from '../components/LogTimeline.svelte';
import QuickLogSheet from '../components/QuickLogSheet.svelte';
import type { LogEntry } from '../types';

const autoEntry: LogEntry = {
	id: 'e1',
	kind: 'spray',
	title: 'Phun AbaGreen 3.6EC',
	targetName: 'Bắp cải · Luống 6',
	detail: '10 ml/bình 16 lít · 2 bình',
	occurredAtLabel: '15/12 07:42',
	dateGroupLabel: 'Hôm nay · 15/12',
	source: 'auto',
	cost: 120000,
	aiChecked: true,
	aiVerdict: 'Phù hợp (mức A)',
	authorName: 'Cô Lan',
};

const voiceEntry: LogEntry = {
	id: 'e2',
	kind: 'water',
	title: 'Tưới cải ngọt',
	targetName: 'Cải ngọt · Luống 2',
	detail: '~10 lít',
	occurredAtLabel: '15/12 06:35',
	dateGroupLabel: 'Hôm nay · 15/12',
	source: 'voice',
};

const manualEntry: LogEntry = {
	id: 'e3',
	kind: 'fertilize',
	title: 'Bón hữu cơ vi sinh cho cà chua',
	targetName: 'Cà chua · Luống 1',
	detail: '1 kg/gốc · 24 gốc',
	occurredAtLabel: '14/12 17:10',
	dateGroupLabel: 'Hôm qua · 14/12',
	source: 'manual',
	cost: 85000,
	aiChecked: true,
	aiVerdict: 'Cần cân nhắc (mức B)',
	overrodeWarning: true,
	syncState: 'pending',
	note: 'Thực hiện dù cảnh báo.',
};

const adjustmentEntry: LogEntry = {
	id: 'e4',
	kind: 'spray',
	title: 'Bản điều chỉnh · Phun AbaGreen 3.6EC',
	detail: '12 ml/bình · 2 bình',
	occurredAtLabel: '15/12 08:05',
	dateGroupLabel: 'Hôm nay · 15/12',
	source: 'manual',
	adjustsEntryId: 'e1',
	adjustmentReason: 'Nhập nhầm liều đã pha',
	photoUrl: '/logo-nomogreen-wordmark.webp',
	photoAlt: 'Ảnh minh họa mẫu',
	syncState: 'failed',
};

describe('LogEntryRow', () => {
	it('hiển thị nguồn auto/voice/manual, AI đã kiểm tra, chi phí, cờ cảnh báo và offline', () => {
		const auto = render(LogEntryRow, { props: { entry: autoEntry } });
		expect(auto.getByText('Phun AbaGreen 3.6EC')).toBeTruthy();
		expect(auto.getByText('Nguồn: Tự sinh')).toBeTruthy();
		expect(auto.getByText('AI đã kiểm tra: Phù hợp (mức A)')).toBeTruthy();
		expect(auto.getByText(/Chi phí: 120\.000 đ/)).toBeTruthy();
		expect(auto.queryByRole('button', { name: /Xóa/ })).toBeNull();

		const voice = render(LogEntryRow, { props: { entry: voiceEntry } });
		expect(voice.getByText('Nguồn: Giọng nói')).toBeTruthy();

		const manual = render(LogEntryRow, { props: { entry: manualEntry } });
		expect(manual.getByText('Nguồn: Thủ công')).toBeTruthy();
		expect(manual.getByText('Thực hiện dù cảnh báo')).toBeTruthy();
		expect(manual.getByText('Chờ đồng bộ')).toBeTruthy();
		expect(manual.getByText(/Cần cân nhắc \(mức B\)/)).toBeTruthy();
	});

	it('bản điều chỉnh giữ lý do, ảnh, trạng thái lỗi đồng bộ và phát onAdjust', async () => {
		const onAdjust = vi.fn();
		const { getByText, getByRole, getByAltText } = render(LogEntryRow, {
			props: { entry: adjustmentEntry, onAdjust },
		});
		expect(getByText('Bản điều chỉnh')).toBeTruthy();
		expect(getByText('Lý do điều chỉnh: Nhập nhầm liều đã pha')).toBeTruthy();
		expect(getByText('Chưa đồng bộ được')).toBeTruthy();
		expect(getByAltText('Ảnh minh họa mẫu')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Điều chỉnh' }));
		expect(onAdjust).toHaveBeenCalledWith(adjustmentEntry);
	});
});

describe('LogTimeline', () => {
	it('nhóm theo ngày, giữ thứ tự và phát onAdjust', async () => {
		const onAdjust = vi.fn();
		const { getByText, getAllByText, getAllByRole } = render(LogTimeline, {
			props: { entries: [autoEntry, voiceEntry, manualEntry], onAdjust },
		});
		expect(getByText('Hôm nay · 15/12')).toBeTruthy();
		expect(getByText('Hôm qua · 14/12')).toBeTruthy();
		expect(getAllByText('Phun AbaGreen 3.6EC').length).toBeGreaterThan(0);
		const adjustButtons = getAllByRole('button', { name: 'Điều chỉnh' });
		expect(adjustButtons).toHaveLength(3);
		await fireEvent.click(adjustButtons[0]);
		expect(onAdjust).toHaveBeenCalledWith(autoEntry);
	});

	it('có loading, lỗi/thử lại, offline và rỗng kèm nhắc kiểm tra AI', async () => {
		const onRetry = vi.fn();
		const { getByText, getByRole, rerender } = render(LogTimeline, {
			props: { entries: [], loading: true },
		});
		expect(getByText('Đang tải nhật ký…')).toBeTruthy();

		await rerender({ loading: false, error: 'Mất mạng', onRetry });
		expect(getByText('Chưa tải được nhật ký')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();

		await rerender({ error: undefined, entries: [], offline: true, onRetry: undefined });
		expect(
			getByText('Chưa có mạng — dữ liệu vẫn xem được, thao tác mới sẽ chờ đồng bộ.'),
		).toBeTruthy();
		expect(getByText('Chưa có hoạt động nào trong nhật ký')).toBeTruthy();
		expect(
			getByText('Bón/phun/dùng thuốc cần kiểm tra với AI trước khi ghi nhật ký.'),
		).toBeTruthy();
	});
});

describe('LogFilterBar', () => {
	it('phát onchange khi đổi loại, nguồn, tìm kiếm và xóa bộ lọc', async () => {
		const onchange = vi.fn();
		const { getByRole, getByLabelText, getByText } = render(LogFilterBar, {
			props: { resultCount: 2, totalCount: 4, onchange },
		});
		expect(getByText('2/4 mục')).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Tưới nước' }));
		expect(onchange).toHaveBeenLastCalledWith({ search: '', kind: 'water', source: 'all' });

		await fireEvent.click(getByRole('button', { name: 'Giọng nói' }));
		expect(onchange).toHaveBeenLastCalledWith({ search: '', kind: 'water', source: 'voice' });

		await fireEvent.input(getByLabelText('Tìm trong nhật ký'), { target: { value: ' cải ' } });
		expect(onchange).toHaveBeenLastCalledWith({ search: 'cải', kind: 'water', source: 'voice' });

		await fireEvent.click(getByRole('button', { name: 'Xóa bộ lọc' }));
		expect(onchange).toHaveBeenLastCalledWith({ search: '', kind: 'all', source: 'all' });
	});
});

describe('LogAdjustmentSheet', () => {
	it('giữ bản ghi gốc, bắt buộc lý do/giá trị và phát bản điều chỉnh (không xóa cứng)', async () => {
		const onSubmit = vi.fn();
		const target: LogEntry = { ...voiceEntry, detail: undefined };
		const { getByText, getByRole, getByLabelText, queryByRole } = render(LogAdjustmentSheet, {
			props: { open: true, entry: target, onSubmit },
		});

		expect(getByText('Bản ghi gốc')).toBeTruthy();
		expect(getByText('Tưới cải ngọt')).toBeTruthy();
		expect(getByText('Không xóa cứng — tạo bản ghi điều chỉnh có lịch sử.')).toBeTruthy();
		expect(queryByRole('button', { name: /Xóa/ })).toBeNull();

		await fireEvent.click(getByRole('button', { name: 'Lưu bản điều chỉnh' }));
		expect(getByText('Nhập giá trị sau điều chỉnh.')).toBeTruthy();
		expect(getByText('Nhập lý do điều chỉnh.')).toBeTruthy();
		expect(onSubmit).not.toHaveBeenCalled();

		await fireEvent.input(getByLabelText(/Giá trị sau điều chỉnh/), {
			target: { value: '12 lít' },
		});
		await fireEvent.input(getByLabelText(/Lý do điều chỉnh/), {
			target: { value: 'Ghi nhầm thể tích' },
		});
		await fireEvent.click(getByRole('button', { name: 'Lưu bản điều chỉnh' }));
		expect(onSubmit).toHaveBeenCalledWith({
			entryId: 'e2',
			correctedValue: '12 lít',
			reason: 'Ghi nhầm thể tích',
			note: undefined,
		});
	});

	it('hiển thị lỗi, đang lưu và trạng thái chưa chọn bản ghi', async () => {
		const { getByText, getByRole, rerender } = render(LogAdjustmentSheet, {
			props: { open: true, entry: voiceEntry, saving: true, error: 'Mất mạng' },
		});
		expect(getByText('Chưa lưu được điều chỉnh')).toBeTruthy();
		expect(getByText('Mất mạng')).toBeTruthy();
		expect(getByRole('button', { name: 'Đang lưu điều chỉnh…' }).hasAttribute('disabled')).toBe(
			true,
		);

		await rerender({ open: true, entry: null, saving: false, error: undefined });
		expect(getByText('Chưa chọn bản ghi để điều chỉnh.')).toBeTruthy();
	});
});

describe('QuickLogSheet', () => {
	it('việc thường gọi onselect, việc phun/bón/dùng thuốc gọi onCheckWithAi và không ghi thẳng', async () => {
		const onselect = vi.fn();
		const onCheckWithAi = vi.fn();
		const normal = render(QuickLogSheet, { props: { open: true, onselect, onCheckWithAi } });
		await fireEvent.click(normal.getByRole('button', { name: /Tưới nước/ }));
		expect(onselect).toHaveBeenCalledWith(expect.objectContaining({ value: 'water' }));
		expect(onCheckWithAi).not.toHaveBeenCalled();
		normal.unmount();

		const ai = render(QuickLogSheet, { props: { open: true, onselect, onCheckWithAi } });
		await fireEvent.click(ai.getByRole('button', { name: /Phun thuốc/ }));
		expect(onCheckWithAi).toHaveBeenCalledWith(
			expect.objectContaining({ value: 'spray', requiresAiCheck: true }),
		);
		expect(onselect).toHaveBeenCalledOnce();
	});

	it('có nút nói/gõ tay, offline và trạng thái loading/lỗi/rỗng', async () => {
		const onVoice = vi.fn();
		const onManual = vi.fn();
		const onRetry = vi.fn();
		const { getByText, getByRole, rerender } = render(QuickLogSheet, {
			props: { open: true, offline: true, onVoice, onManual },
		});
		expect(getByText('Chưa có mạng — việc ghi nhanh sẽ xếp hàng chờ đồng bộ.')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Nói để ghi' }));
		await fireEvent.click(getByRole('button', { name: 'Gõ tay' }));
		expect(onVoice).toHaveBeenCalledOnce();
		expect(onManual).toHaveBeenCalledOnce();

		await rerender({ open: true, loading: true });
		expect(getByText('Đang tải việc nhanh…')).toBeTruthy();

		await rerender({ open: true, loading: false, error: 'Mất mạng', onRetry });
		expect(getByText('Chưa tải được danh sách việc nhanh')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();

		await rerender({ open: true, error: undefined, options: [], onRetry: undefined });
		expect(getByText('Chưa có việc nhanh nào.')).toBeTruthy();
	});
});
