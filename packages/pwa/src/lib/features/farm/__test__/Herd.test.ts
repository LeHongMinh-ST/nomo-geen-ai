import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import EggCollectionEntry from '../components/EggCollectionEntry.svelte';
import FeedPlanCard from '../components/FeedPlanCard.svelte';
import HerdCard from '../components/HerdCard.svelte';
import HerdMovementSheet from '../components/HerdMovementSheet.svelte';
import VaccinationRecordSheet from '../components/VaccinationRecordSheet.svelte';
import VaccinationTimeline from '../components/VaccinationTimeline.svelte';
import WeightSampleForm from '../components/WeightSampleForm.svelte';
import type { FeedPlanData, HerdData, VaccinationItem } from '../types';

const herd: HerdData = {
	id: 'herd-ga',
	name: 'Đàn gà thả vườn',
	speciesLabel: 'Gà ta',
	purposeLabel: '30 thịt · 12 mái đẻ',
	count: 42,
	countUnit: 'con',
	breakdownLabel: '30 gà thịt · 12 mái đẻ',
	ageLabel: '105 ngày tuổi',
	avgWeightLabel: '1,6 kg/con',
	eggsPerDayLabel: '8 quả/ngày',
	feedPerDayLabel: '3,2 kg/ngày',
	feedStockLabel: 'Còn 25 kg · đủ 7 ngày',
	withdrawalStatus: 'waiting',
	withdrawalLabel: 'Ngưng thuốc · còn 14 ngày',
	withdrawalUntilLabel: '30/12 17:00',
	healthLabel: 'Ổn định',
	note: 'Nhắc Newcastle Lasota mũi 2 cho 12 mái đẻ ngày 18/12.',
};

const feedPlan: FeedPlanData = {
	feedName: 'Cám viên 28% đạm (mẫu)',
	amountPerDayLabel: '3,2 kg/ngày cả đàn',
	stockLabel: 'Còn 25 kg',
	daysLeft: 7,
	mealsPerDay: 3,
	mealTimes: ['06:30', '11:30', '16:30'],
	status: 'ok',
	note: 'Chia 3 bữa, theo dõi lượng cám còn lại.',
};

const vaccinationItems: VaccinationItem[] = [
	{
		id: 'v1',
		name: 'Newcastle Lasota mũi 2',
		method: 'Nhỏ mắt/mũi',
		doseLabel: '1 liều/con',
		dueDayLabel: '18 Th12',
		dueDateLabel: '18/12/2026',
		status: 'due',
		note: '12 mái đẻ.',
		requiresCheck: true,
	},
	{
		id: 'v2',
		name: 'Gumboro',
		method: 'Cho uống',
		dueDayLabel: '25 Th11',
		dueDateLabel: '25/11/2026',
		status: 'done',
		doneAtLabel: 'Đã cho uống 25/11 07:30',
	},
	{
		id: 'v3',
		name: 'Tẩy giun',
		method: 'Trộn thức ăn',
		dueDayLabel: '10 Th12',
		status: 'overdue',
		requiresCheck: true,
	},
];

describe('HerdCard', () => {
	it('hiển thị số con, cơ cấu, chỉ số, ngưng thuốc và phát callback', async () => {
		const onOpen = vi.fn();
		const onRecordMovement = vi.fn();
		const { getByText, getByRole } = render(HerdCard, {
			props: { herd, onOpen, onRecordMovement },
		});
		expect(getByText('Đàn gà thả vườn')).toBeTruthy();
		expect(getByText('Gà ta · 30 thịt · 12 mái đẻ')).toBeTruthy();
		expect(getByText('42 con')).toBeTruthy();
		expect(getByText('30 gà thịt · 12 mái đẻ')).toBeTruthy();
		expect(getByText('105 ngày tuổi')).toBeTruthy();
		expect(getByText('1,6 kg/con')).toBeTruthy();
		expect(getByText('8 quả/ngày')).toBeTruthy();
		expect(getByText('3,2 kg/ngày')).toBeTruthy();
		expect(getByText('Còn 25 kg · đủ 7 ngày')).toBeTruthy();
		expect(getByText('Ngưng thuốc · còn 14 ngày')).toBeTruthy();
		expect(getByText('Đến 30/12 17:00')).toBeTruthy();
		expect(getByText(/Nhắc Newcastle Lasota/)).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Ghi biến động' }));
		await fireEvent.click(getByRole('button', { name: 'Mở sổ đàn' }));
		expect(onRecordMovement).toHaveBeenCalledWith(herd);
		expect(onOpen).toHaveBeenCalledWith(herd);
	});

	it('có loading, lỗi/thử lại và rỗng', async () => {
		const onRetry = vi.fn();
		const onAdd = vi.fn();
		const { getByText, getByRole, rerender } = render(HerdCard, {
			props: { loading: true },
		});
		expect(getByText('Đang tải sổ đàn…')).toBeTruthy();
		await rerender({ loading: false, error: 'Mất mạng', onRetry });
		expect(getByText('Chưa tải được sổ đàn')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();
		await rerender({ error: undefined, herd: null, onRetry: undefined, onAdd });
		expect(getByText('Chưa có đàn nào')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Khai báo đàn' }));
		expect(onAdd).toHaveBeenCalledOnce();
	});
});

describe('HerdMovementSheet', () => {
	it('biến động theo sự kiện (không sửa trực tiếp tổng đàn), xem trước tồn đàn và phát sự kiện', async () => {
		const onSubmit = vi.fn();
		const { getByText, getByRole, getByLabelText } = render(HerdMovementSheet, {
			props: {
				open: true,
				herdName: 'Đàn gà thả vườn',
				currentCount: 42,
				initial: { occurredAt: '2026-12-15T08:00', recordedBy: 'Cô Lan' },
				onSubmit,
			},
		});

		expect(getByText('Số con hiện tại: 42')).toBeTruthy();
		expect(getByText('Không cho sửa trực tiếp tổng số con.')).toBeTruthy();
		expect(
			getByText(
				'Số con thay đổi theo sự kiện có ngày; không sửa trực tiếp tổng đàn. Mọi sự kiện lưu người ghi, ngày giờ, ghi chú và ảnh.',
			),
		).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Lưu biến động' }));
		expect(getByText('Chọn loại biến động.')).toBeTruthy();
		expect(getByText('Nhập số con lớn hơn 0.')).toBeTruthy();
		expect(onSubmit).not.toHaveBeenCalled();

		await fireEvent.click(getByRole('button', { name: /Chết/ }));
		await fireEvent.input(getByLabelText('Số con'), { target: { value: '2' } });
		expect(getByText('Ước tính tồn đàn: 42 → 40')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Lưu biến động' }));
		expect(onSubmit).toHaveBeenLastCalledWith({
			type: 'death',
			count: 2,
			occurredAt: '2026-12-15T08:00',
			recordedBy: 'Cô Lan',
			note: undefined,
			photoUrl: undefined,
		});

		await fireEvent.click(getByRole('button', { name: /Nhập thêm/ }));
		await fireEvent.input(getByLabelText('Số con'), { target: { value: '3' } });
		expect(getByText('Ước tính tồn đàn: 42 → 45')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Lưu biến động' }));
		expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'add', count: 3 }));
	});

	it('chặn số con giảm vượt tồn đàn hiện tại', async () => {
		const onSubmit = vi.fn();
		const { getByRole, getByLabelText, getAllByText } = render(HerdMovementSheet, {
			props: {
				open: true,
				currentCount: 10,
				initial: { occurredAt: '2026-12-15T08:00' },
				onSubmit,
			},
		});
		await fireEvent.click(getByRole('button', { name: /Chết/ }));
		await fireEvent.input(getByLabelText('Số con'), { target: { value: '12' } });
		expect(getAllByText(/không được vượt tồn đàn hiện tại \(10 con\)/).length).toBeGreaterThan(0);
		await fireEvent.click(getByRole('button', { name: 'Lưu biến động' }));
		expect(
			getAllByText('Số con giảm không được vượt tồn đàn hiện tại (10 con).').length,
		).toBeGreaterThan(0);
		expect(onSubmit).not.toHaveBeenCalled();
	});

	it('hiển thị lỗi, offline, ảnh và nút hủy', async () => {
		const onCancel = vi.fn();
		const onPickPhoto = vi.fn();
		const { getByText, getByRole } = render(HerdMovementSheet, {
			props: {
				open: true,
				error: 'Không lưu được biến động',
				offline: true,
				photoUrl: '/logo-nomogreen-wordmark.webp',
				onPickPhoto,
				onCancel,
			},
		});
		expect(getByText('Không lưu được biến động')).toBeTruthy();
		expect(getByText('Chưa có mạng — sự kiện sẽ chờ đồng bộ khi có mạng.')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thêm ảnh' }));
		await fireEvent.click(getByRole('button', { name: 'Hủy' }));
		expect(onPickPhoto).toHaveBeenCalledOnce();
		expect(onCancel).toHaveBeenCalledOnce();
	});
});

describe('WeightSampleForm', () => {
	it('bắt buộc số con/cân nặng/ngày giờ và phát cân nặng kg đã chuẩn hóa', async () => {
		const onSubmit = vi.fn();
		const { getByText, getByRole, getByLabelText } = render(WeightSampleForm, {
			props: { initial: { sampledAt: '2026-12-15T08:00' }, onSubmit },
		});
		await fireEvent.click(getByRole('button', { name: 'Lưu kết quả cân' }));
		expect(getByText('Nhập số con cân lớn hơn 0.')).toBeTruthy();
		expect(getByText('Nhập cân nặng lớn hơn 0.')).toBeTruthy();
		expect(onSubmit).not.toHaveBeenCalled();

		await fireEvent.input(getByLabelText('Số con cân'), { target: { value: '5' } });
		await fireEvent.input(getByLabelText('Cân nặng trung bình'), {
			target: { value: '1.6' },
		});
		await fireEvent.click(getByRole('button', { name: 'Lưu kết quả cân' }));
		expect(onSubmit).toHaveBeenCalledWith({
			sampleCount: 5,
			averageWeightKg: 1.6,
			sampledAt: '2026-12-15T08:00',
			note: undefined,
		});
	});

	it('có lỗi, offline, đang lưu và nút hủy', async () => {
		const onCancel = vi.fn();
		const { getByText, getByRole } = render(WeightSampleForm, {
			props: {
				error: 'Không lưu được',
				offline: true,
				onCancel,
			},
		});
		expect(getByText('Chưa lưu được kết quả cân')).toBeTruthy();
		expect(getByText('Không lưu được')).toBeTruthy();
		expect(getByText('Chưa có mạng — kết quả cân sẽ chờ đồng bộ khi có mạng.')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Hủy' }));
		expect(onCancel).toHaveBeenCalledOnce();
	});
});

describe('FeedPlanCard', () => {
	it('hiển thị loại cám, lượng/ngày, tồn kho, số ngày, bữa ăn, trạng thái và phát callback', async () => {
		const onRecordFeed = vi.fn();
		const onAdjust = vi.fn();
		const { getByText, getByRole } = render(FeedPlanCard, {
			props: { plan: feedPlan, herdName: 'Đàn gà thả vườn', onRecordFeed, onAdjust },
		});
		expect(getByText('Đàn gà thả vườn')).toBeTruthy();
		expect(getByText('Cám viên 28% đạm (mẫu)')).toBeTruthy();
		expect(getByText('Đủ dùng')).toBeTruthy();
		expect(getByText('3,2 kg/ngày cả đàn')).toBeTruthy();
		expect(getByText('Còn 25 kg')).toBeTruthy();
		expect(getByText('7 ngày')).toBeTruthy();
		expect(getByText('3 bữa/ngày · 06:30, 11:30, 16:30')).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Ghi nhận cho ăn' }));
		await fireEvent.click(getByRole('button', { name: 'Điều chỉnh kế hoạch' }));
		expect(onRecordFeed).toHaveBeenCalledOnce();
		expect(onAdjust).toHaveBeenCalledOnce();
	});

	it('có trạng thái sắp hết, loading, lỗi/thử lại và rỗng', async () => {
		const low = render(FeedPlanCard, {
			props: {
				plan: {
					...feedPlan,
					status: 'low',
					statusLabel: 'Sắp hết — cần bổ sung',
					daysLeft: 2,
				},
			},
		});
		expect(low.getByText('Sắp hết — cần bổ sung')).toBeTruthy();
		expect(low.getByText('2 ngày')).toBeTruthy();

		const onRetry = vi.fn();
		const { getByText, getByRole, rerender } = render(FeedPlanCard, {
			props: { loading: true },
		});
		expect(getByText('Đang tải kế hoạch cho ăn…')).toBeTruthy();
		await rerender({ loading: false, error: 'Mất mạng', onRetry });
		expect(getByText('Chưa tải được kế hoạch cho ăn')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();
		await rerender({ error: undefined, plan: { ...feedPlan, status: 'empty' } });
		expect(getByText('Chưa có kế hoạch cho ăn')).toBeTruthy();
	});
});

describe('VaccinationTimeline', () => {
	it('hiển thị mốc ngày, trạng thái, nguồn tham khảo; mở kiểm tra trước khi tiêm và ghi nhận', async () => {
		const onRecord = vi.fn();
		const onCheckBeforeInject = vi.fn();
		const { getByText, getAllByRole, queryByText } = render(VaccinationTimeline, {
			props: { items: vaccinationItems, onRecord, onCheckBeforeInject },
		});
		expect(getByText('Newcastle Lasota mũi 2')).toBeTruthy();
		expect(getByText('Đến lịch')).toBeTruthy();
		expect(getByText('18 Th12')).toBeTruthy();
		expect(getByText('Nhỏ mắt/mũi · 1 liều/con')).toBeTruthy();
		expect(getByText('Đã cho uống 25/11 07:30')).toBeTruthy();
		expect(getByText('Quá hạn')).toBeTruthy();
		expect(getByText(/Lịch tiêm phòng tham khảo, theo hướng dẫn thú y địa phương/)).toBeTruthy();

		const checkButtons = getAllByRole('button', { name: 'Kiểm tra trước khi tiêm' });
		expect(checkButtons).toHaveLength(2);
		await fireEvent.click(checkButtons[0]);
		expect(onCheckBeforeInject).toHaveBeenCalledWith(vaccinationItems[0]);

		const recordButtons = getAllByRole('button', { name: 'Ghi nhận đã tiêm' });
		expect(recordButtons).toHaveLength(2);
		await fireEvent.click(recordButtons[0]);
		expect(onRecord).toHaveBeenCalledWith(vaccinationItems[0]);
		// Việc đã làm không hiện nút hành động.
		expect(queryByText('Newcastle Lasota mũi 2', { selector: 'button' })).toBeNull();
	});

	it('có loading, lỗi/thử lại và rỗng', async () => {
		const onRetry = vi.fn();
		const { getByText, getByRole, rerender } = render(VaccinationTimeline, {
			props: { items: [], loading: true },
		});
		expect(getByText('Đang tải lịch tiêm phòng…')).toBeTruthy();
		await rerender({ loading: false, error: 'Mất mạng', onRetry });
		expect(getByText('Chưa tải được lịch tiêm phòng')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();
		await rerender({ error: undefined, items: [], onRetry: undefined });
		expect(getByText('Chưa có lịch tiêm phòng')).toBeTruthy();
	});
});

describe('VaccinationRecordSheet', () => {
	it('tiền điền từ mốc vắc-xin, phát mũi tiêm và có trạng thái lỗi/offline', async () => {
		const onSubmit = vi.fn();
		const first = render(VaccinationRecordSheet, {
			props: {
				open: true,
				item: vaccinationItems[0],
				initial: { vaccinatedAt: '2026-12-18T07:30', recordedBy: 'Cô Lan' },
				onSubmit,
			},
		});
		const { getByText, getByRole, getByLabelText } = first;
		expect(getByText('Newcastle Lasota mũi 2')).toBeTruthy();
		expect((getByLabelText(/Tên vắc-xin/) as HTMLInputElement).value).toBe(
			'Newcastle Lasota mũi 2',
		);
		expect((getByLabelText(/Cách dùng/) as HTMLInputElement).value).toBe('Nhỏ mắt/mũi');
		expect(getByText(/Lịch tiêm phòng tham khảo, theo hướng dẫn thú y địa phương/)).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Lưu mũi tiêm' }));
		expect(onSubmit).toHaveBeenCalledWith({
			itemId: 'v1',
			vaccineName: 'Newcastle Lasota mũi 2',
			method: 'Nhỏ mắt/mũi',
			doseLabel: '1 liều/con',
			vaccinatedAt: '2026-12-18T07:30',
			recordedBy: 'Cô Lan',
			note: undefined,
		});
		first.unmount();

		const errorState = render(VaccinationRecordSheet, {
			props: {
				open: true,
				item: null,
				error: 'Không lưu được',
				offline: true,
				onSubmit,
			},
		});
		expect(errorState.getByText('Chưa lưu được mũi tiêm')).toBeTruthy();
		expect(
			errorState.getByText('Chưa có mạng — mũi tiêm sẽ chờ đồng bộ khi có mạng.'),
		).toBeTruthy();
		await fireEvent.click(errorState.getByRole('button', { name: 'Lưu mũi tiêm' }));
		expect(errorState.getByText('Nhập tên vắc-xin.')).toBeTruthy();
		expect(errorState.getByText('Chọn ngày giờ tiêm.')).toBeTruthy();
	});
});

describe('EggCollectionEntry', () => {
	it('gắn cờ Không nên dùng khi đang ngưng thuốc và phát flaggedForDiscard', async () => {
		const onSubmit = vi.fn();
		const { getAllByText, getByText, getByRole } = render(EggCollectionEntry, {
			props: {
				safetyStatus: 'forbidden',
				withdrawalUntilLabel: '30/12 17:00',
				initial: { count: 8, collectedAt: '2026-12-15T07:00', note: 'Đàn 12 mái đẻ' },
				onSubmit,
			},
		});
		expect(getAllByText('Không nên dùng').length).toBeGreaterThan(0);
		expect(getByText('Ngưng thuốc đến 30/12 17:00')).toBeTruthy();
		expect(getByText(/không đưa trứng vào bữa ăn, nên loại bỏ và vẫn ghi nhận/)).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Lưu lượt thu trứng' }));
		expect(onSubmit).toHaveBeenCalledWith({
			count: 8,
			collectedAt: '2026-12-15T07:00',
			note: 'Đàn 12 mái đẻ',
			flaggedForDiscard: true,
		});
	});

	it('hiển thị an toàn khi không ngưng thuốc, bắt buộc số trứng/ngày giờ và có lỗi/offline', async () => {
		const onSubmit = vi.fn();
		const safe = render(EggCollectionEntry, {
			props: {
				safetyStatus: 'safe',
				initial: { count: 8, collectedAt: '2026-12-15T07:00' },
				onSubmit,
			},
		});
		expect(safe.queryByText('Không nên dùng')).toBeNull();
		const safeQueries = safe;
		expect(
			safe.getByText(
				'Trạng thái an toàn do dữ liệu cửa sổ ngưng thuốc cung cấp; không tự suy đoán.',
			),
		).toBeTruthy();
		await fireEvent.click(safeQueries.getByRole('button', { name: 'Lưu lượt thu trứng' }));
		expect(onSubmit).toHaveBeenCalledWith({
			count: 8,
			collectedAt: '2026-12-15T07:00',
			note: undefined,
			flaggedForDiscard: false,
		});
		safe.unmount();

		const invalid = render(EggCollectionEntry, {
			props: { safetyStatus: 'safe', onSubmit },
		});
		await fireEvent.click(invalid.getByRole('button', { name: 'Lưu lượt thu trứng' }));
		expect(invalid.getByText('Nhập số trứng lớn hơn 0.')).toBeTruthy();
		expect(invalid.getByText('Chọn ngày giờ thu trứng.')).toBeTruthy();
		invalid.unmount();

		const errorState = render(EggCollectionEntry, {
			props: {
				safetyStatus: 'forbidden',
				error: 'Không lưu được',
				offline: true,
				onSubmit,
			},
		});
		expect(errorState.getByText('Chưa lưu được lượt thu trứng')).toBeTruthy();
		expect(
			errorState.getByText('Chưa có mạng — lượt thu trứng sẽ chờ đồng bộ khi có mạng.'),
		).toBeTruthy();
	});
});
