import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import DataCompletenessMeter from '../components/DataCompletenessMeter.svelte';
import HarvestForm from '../components/HarvestForm.svelte';
import PreHarvestCheckFlow from '../components/PreHarvestCheckFlow.svelte';
import type { PreHarvestResult } from '../types';

const cautionResult: PreHarvestResult = {
	outcome: 'caution',
	conclusion: 'Rau muống đã hết cách ly cho người lớn, nhưng nên đợi thêm 2 ngày cho trẻ nhỏ.',
	targetName: 'Rau muống · Luống 4',
	productName: 'AbaGreen 3.6EC',
	criteria: [
		{ state: 'pass', text: 'Đã qua 7 ngày cách ly' },
		{ state: 'warn', text: 'Phun 2 loại thuốc liền nhau, nhà có trẻ nhỏ' },
	],
	safeAt: '15/12',
	adultsSafeAt: '15/12',
	sensitiveSafeAt: '17/12',
	sensitiveGroups: ['Trẻ nhỏ'],
	completeness: 80,
	reasons: [
		{
			code: 'BR-HV-06',
			label: 'Cộng dồn 2 hoạt chất trong 14 ngày',
			remediation: 'Đợi thêm 2 ngày cho trẻ nhỏ.',
		},
	],
};

const notYetResult: PreHarvestResult = {
	outcome: 'not_yet',
	conclusion: 'Chưa nên thu hoạch dưa leo: còn 3 ngày cách ly.',
	targetName: 'Dưa leo · Giàn 2',
	productName: 'Emaben 2.0EC',
	criteria: [{ state: 'fail', text: 'Còn 3 ngày cách ly' }],
	safeAt: '18/12 17:30',
	completeness: 60,
};

const safeResult: PreHarvestResult = {
	outcome: 'safe',
	conclusion: 'Cải ngọt đã an toàn để cả nhà ăn từ hôm nay.',
	targetName: 'Cải ngọt · Luống 2',
	criteria: [{ state: 'pass', text: 'Đã qua 7 ngày cách ly' }],
	safeAt: '15/12',
	completeness: 95,
};

describe('DataCompletenessMeter', () => {
	it('hiển thị độ đầy đủ và cảnh báo khi dưới 70%', async () => {
		const { getByText, rerender } = render(DataCompletenessMeter, {
			props: { value: 80 },
		});
		expect(getByText('Nhật ký vụ này đầy đủ 80%')).toBeTruthy();

		await rerender({ value: 60 });
		expect(getByText('Nhật ký vụ này đầy đủ 60%')).toBeTruthy();
		expect(getByText('Nhật ký còn thiếu — kết quả không thể kết luận an toàn.')).toBeTruthy();
	});
});

describe('PreHarvestCheckFlow', () => {
	it('Cần chú ý: tách người lớn/trẻ nhỏ, completeness, disclaimer và CTA hái/nhắc ngày', async () => {
		const onHarvestForAdults = vi.fn();
		const onRemindSafeDate = vi.fn();
		const { getByText, queryByText, getByRole } = render(PreHarvestCheckFlow, {
			props: { result: cautionResult, onHarvestForAdults, onRemindSafeDate },
		});
		expect(getByText('Cần chú ý')).toBeTruthy();
		expect(getByText('Mức B')).toBeTruthy();
		expect(getByText('Người lớn dùng được từ 15/12')).toBeTruthy();
		expect(getByText('Trẻ nhỏ dùng từ 17/12')).toBeTruthy();
		expect(getByText('Nhật ký vụ này đầy đủ 80%')).toBeTruthy();
		expect(queryByText('BR-HV-06')).toBeNull();
		expect(getByText(/không thay thế xét nghiệm dư lượng/)).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Hái cho người lớn & ghi nhận' }));
		await fireEvent.click(getByRole('button', { name: 'Nhắc tôi ngày 17/12' }));
		expect(onHarvestForAdults).toHaveBeenCalledOnce();
		expect(onRemindSafeDate).toHaveBeenCalledOnce();
	});

	it('Chưa nên: chỉ nhắc ngày an toàn, không có CTA hái', async () => {
		const onHarvestForAdults = vi.fn();
		const onRemindSafeDate = vi.fn();
		const { getByText, getByRole, queryByRole } = render(PreHarvestCheckFlow, {
			props: { result: notYetResult, onHarvestForAdults, onRemindSafeDate },
		});
		expect(getByText('Chưa nên thu hoạch')).toBeTruthy();
		expect(getByText('Mức C')).toBeTruthy();
		expect(getByText('Nhật ký còn thiếu — kết quả không thể kết luận an toàn.')).toBeTruthy();
		expect(queryByRole('button', { name: /Hái cho người lớn/ })).toBeNull();
		await fireEvent.click(getByRole('button', { name: 'Nhắc tôi ngày an toàn' }));
		expect(onRemindSafeDate).toHaveBeenCalledOnce();
	});

	it('An toàn: CTA ghi nhận thu hoạch', async () => {
		const onHarvestForAdults = vi.fn();
		const onRemindSafeDate = vi.fn();
		const { getByText, getByRole } = render(PreHarvestCheckFlow, {
			props: { result: safeResult, onHarvestForAdults, onRemindSafeDate },
		});
		expect(getByText('An toàn')).toBeTruthy();
		expect(getByText('Mức A')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Ghi nhận thu hoạch' }));
		expect(onHarvestForAdults).toHaveBeenCalledOnce();
	});

	it('có loading, lỗi/thử lại và rỗng', async () => {
		const onRetry = vi.fn();
		const { getByText, getByRole, rerender } = render(PreHarvestCheckFlow, {
			props: { loading: true },
		});
		expect(getByText('Đang kiểm tra trước thu hoạch…')).toBeTruthy();

		await rerender({ loading: false, error: 'Mất mạng', onRetry });
		expect(getByText('Chưa kiểm tra được trước thu hoạch')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();

		await rerender({ error: undefined, result: null, onRetry: undefined });
		expect(getByText('Chọn đối tượng cần kiểm tra')).toBeTruthy();
	});
});

describe('HarvestForm', () => {
	it('validate bắt buộc trước khi gửi', async () => {
		const onsubmit = vi.fn();
		const { getByRole, getByText } = render(HarvestForm, {
			props: { allowContinuous: true, onsubmit },
		});

		await fireEvent.click(getByRole('button', { name: 'Lưu thu hoạch' }));
		expect(getByText('Nhập sản lượng lớn hơn 0')).toBeTruthy();
		expect(getByText('Chọn ngày giờ thu hoạch')).toBeTruthy();
		expect(getByText('Chọn chất lượng')).toBeTruthy();
		expect(getByText('Chọn mục đích')).toBeTruthy();
		expect(onsubmit).not.toHaveBeenCalled();
	});

	it('gửi đủ dữ liệu, hỗ trợ thu liên tục trứng/sữa', async () => {
		const onsubmit = vi.fn();
		const { getByRole } = render(HarvestForm, {
			props: {
				allowContinuous: true,
				initial: { harvestedAt: '2026-12-15T07:30' },
				onsubmit,
			},
		});
		await fireEvent.input(getByRole('spinbutton', { name: 'Sản lượng' }), {
			target: { value: '12' },
		});
		await fireEvent.click(getByRole('button', { name: 'Khá' }));
		await fireEvent.click(getByRole('button', { name: 'Gia đình' }));
		await fireEvent.click(getByRole('switch', { name: /Thu liên tục/ }));
		await fireEvent.click(getByRole('button', { name: 'Lưu thu hoạch' }));
		expect(onsubmit).toHaveBeenCalledOnce();
		expect(onsubmit.mock.calls[0][0]).toMatchObject({
			quantity: 12,
			unit: 'kg',
			harvestedAt: '2026-12-15T07:30',
			quality: 'fair',
			purpose: 'family',
			continuous: true,
		});
	});

	it('trạng thái offline/pending/failed, loading, ảnh và hủy', async () => {
		const onRetrySync = vi.fn();
		const onPickPhoto = vi.fn();
		const onRemovePhoto = vi.fn();
		const oncancel = vi.fn();
		const { getByText, getByRole, rerender, getByAltText } = render(HarvestForm, {
			props: {
				offline: true,
				initial: { harvestedAt: '2026-12-15T07:30' },
				onPickPhoto,
				oncancel,
			},
		});
		expect(getByText('Chưa có mạng — lượt thu hoạch sẽ được lưu chờ đồng bộ.')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thêm ảnh' }));
		expect(onPickPhoto).toHaveBeenCalledOnce();
		await fireEvent.click(getByRole('button', { name: 'Hủy' }));
		expect(oncancel).toHaveBeenCalledOnce();

		await rerender({
			offline: false,
			syncState: 'failed',
			loading: false,
			initial: { harvestedAt: '2026-12-15T07:30' },
			onRetrySync,
			photoUrl: 'data:image/svg+xml,%3Csvg/%3E',
			onRemovePhoto,
			onsubmit: vi.fn(),
		});
		expect(getByText('Chưa đồng bộ được lượt thu hoạch.')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại đồng bộ' }));
		expect(onRetrySync).toHaveBeenCalledOnce();
		expect(getByAltText('Ảnh thu hoạch')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Xóa ảnh' }));
		expect(onRemovePhoto).toHaveBeenCalledOnce();

		await rerender({
			loading: true,
			initial: { harvestedAt: '2026-12-15T07:30' },
			onsubmit: vi.fn(),
		});
		expect(getByRole('button', { name: 'Đang lưu…' }).hasAttribute('disabled')).toBe(true);
	});
});
