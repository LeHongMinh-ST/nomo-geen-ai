import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import CropDetailHeader from '../components/CropDetailHeader.svelte';
import GrowthStageBar from '../components/GrowthStageBar.svelte';
import ProductionUnitCard from '../components/ProductionUnitCard.svelte';
import type { CropDetailData, GrowthStage, ProductionUnitData } from '../types';

const stages: GrowthStage[] = [
	{ id: 's1', label: 'Gieo', startDay: 0, endDay: 7 },
	{ id: 's2', label: 'Cây con', startDay: 8, endDay: 18 },
	{ id: 's3', label: 'Phát triển lá', startDay: 19, endDay: 30 },
];

const cropUnit: ProductionUnitData = {
	id: 'unit-cai',
	kind: 'crop',
	name: 'Cải ngọt',
	subtitle: 'Luống 2 · ~10 m²',
	stageLabel: 'Phát triển lá',
	stageIndex: 2,
	stages,
	ageLabel: '28 ngày sau trồng',
	healthScore: 82,
	healthLabel: 'Tốt',
	nextTask: { title: 'Kiểm tra sâu tơ', dueLabel: 'Hôm nay 16:00' },
	status: 'ok',
	statusLabel: 'Ổn định',
};

const herdUnit: ProductionUnitData = {
	id: 'unit-ga',
	kind: 'herd',
	name: 'Gà thả vườn',
	ageLabel: '105 ngày tuổi',
	healthScore: 78,
	status: 'warning',
	statusLabel: 'Cần chú ý',
};

const cropDetail: CropDetailData = {
	name: 'Cải ngọt',
	variety: 'Giống địa phương',
	siteLabel: 'Luống 2 · Vườn sau nhà',
	areaLabel: '~10 m²',
	plantedAtLabel: '10/11/2026',
	ageLabel: '28 ngày sau trồng',
	stageLabel: 'Phát triển lá',
	stageIndex: 2,
	stages,
	healthScore: 82,
	healthLabel: 'Tốt',
	healthSource: 'Tổng hợp từ nhật ký',
	harvestWindowLabel: '25–40 ngày sau trồng',
	nextTask: { title: 'Kiểm tra sâu tơ', dueLabel: 'Hôm nay 16:00' },
};

describe('ProductionUnitCard', () => {
	it('biến thể cây hiển thị giai đoạn, tuổi, sức khỏe, việc tiếp theo và phát callback', async () => {
		const onOpen = vi.fn();
		const onNextTask = vi.fn();
		const { getByText, getByRole, container } = render(ProductionUnitCard, {
			props: { unit: cropUnit, onOpen, onNextTask },
		});

		expect(getByText('Cây trồng')).toBeTruthy();
		expect(getByText('Cải ngọt')).toBeTruthy();
		expect(getByText('Luống 2 · ~10 m²')).toBeTruthy();
		expect(getByText('28 ngày sau trồng')).toBeTruthy();
		expect(getByText('Giai đoạn: Phát triển lá')).toBeTruthy();
		expect(getByText('82')).toBeTruthy();
		expect(getByText('Kiểm tra sâu tơ')).toBeTruthy();
		expect(container.querySelector('[aria-current="step"]')?.textContent).toContain(
			'Phát triển lá',
		);
		expect(getByText('Ổn định')).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Mở việc tiếp theo' }));
		expect(onNextTask).toHaveBeenCalledWith(cropUnit);
		await fireEvent.click(getByRole('button', { name: 'Xem chi tiết' }));
		expect(onOpen).toHaveBeenCalledWith(cropUnit);
	});

	it('biến thể đàn/ao hiển thị nhãn đúng và có trạng thái loading/lỗi/rỗng', async () => {
		const herd = render(ProductionUnitCard, { props: { unit: herdUnit } });
		expect(herd.getByText('Sổ đàn')).toBeTruthy();
		expect(herd.getByText('Cần chú ý')).toBeTruthy();

		const pond = {
			...cropUnit,
			id: 'unit-ao',
			kind: 'pond' as const,
			name: 'Ao cá sau nhà',
			stages: undefined,
			stageIndex: undefined,
			stageLabel: undefined,
			healthScore: null,
			status: undefined,
			statusLabel: undefined,
		};
		const pondResult = render(ProductionUnitCard, { props: { unit: pond } });
		expect(pondResult.getByText('Ao cá')).toBeTruthy();

		const onRetry = vi.fn();
		const onAdd = vi.fn();
		const list = render(ProductionUnitCard, { props: { loading: true } });
		expect(list.getByText('Đang tải đơn vị sản xuất…')).toBeTruthy();
		await list.rerender({ loading: false, error: 'Mất mạng', onRetry });
		expect(list.getByText('Chưa tải được đơn vị sản xuất')).toBeTruthy();
		await fireEvent.click(list.getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();
		await list.rerender({ error: undefined, unit: null, onRetry: undefined, onAdd });
		expect(list.getByText('Chưa có đơn vị sản xuất')).toBeTruthy();
		await fireEvent.click(list.getByRole('button', { name: 'Thêm cây, đàn hoặc ao' }));
		expect(onAdd).toHaveBeenCalledOnce();
	});
});

describe('CropDetailHeader & GrowthStageBar', () => {
	it('chi tiết cây hiển thị mốc, giai đoạn, sức khỏe, việc tiếp theo và nút quay lại/sửa', async () => {
		const onBack = vi.fn();
		const onEdit = vi.fn();
		const onNextTask = vi.fn();
		const { getByText, getByRole, container } = render(CropDetailHeader, {
			props: { crop: cropDetail, onBack, onEdit, onNextTask },
		});

		expect(getByText('Cải ngọt')).toBeTruthy();
		expect(getByText('Giống địa phương')).toBeTruthy();
		expect(getByText('Luống 2 · Vườn sau nhà')).toBeTruthy();
		expect(getByText('~10 m²')).toBeTruthy();
		expect(getByText('10/11/2026')).toBeTruthy();
		expect(getByText('25–40 ngày sau trồng')).toBeTruthy();
		expect(getByText('82')).toBeTruthy();
		expect(container.querySelector('[aria-current="step"]')?.textContent).toContain(
			'Phát triển lá',
		);

		await fireEvent.click(getByRole('button', { name: 'Quay lại' }));
		await fireEvent.click(getByRole('button', { name: 'Sửa' }));
		await fireEvent.click(getByRole('button', { name: 'Mở việc tiếp theo' }));
		expect(onBack).toHaveBeenCalledOnce();
		expect(onEdit).toHaveBeenCalledOnce();
		expect(onNextTask).toHaveBeenCalledOnce();
	});

	it('có trạng thái loading/lỗi/rỗng cho chi tiết cây', async () => {
		const onRetry = vi.fn();
		const { getByText, getByRole, rerender } = render(CropDetailHeader, {
			props: { loading: true },
		});
		expect(getByText('Đang tải đơn vị sản xuất…')).toBeTruthy();
		await rerender({ loading: false, error: 'Mất mạng', onRetry });
		expect(getByText('Chưa tải được đơn vị sản xuất')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();
		await rerender({ error: undefined, crop: null });
		expect(getByText('Chưa có đơn vị sản xuất')).toBeTruthy();
	});

	it('GrowthStageBar hiển thị ngày và trạng thái hiện tại/loading/rỗng', () => {
		const { getByText } = render(GrowthStageBar, {
			props: { stages, stageIndex: 1, ageLabel: '15 ngày sau trồng' },
		});
		expect(getByText('Giai đoạn: Cây con')).toBeTruthy();
		expect(getByText('Ngày 8–18')).toBeTruthy();
		expect(getByText('Tuổi: 15 ngày sau trồng')).toBeTruthy();

		const loading = render(GrowthStageBar, { props: { stages, loading: true } });
		expect(loading.getByText('Đang tải…')).toBeTruthy();

		const withCurrent = render(GrowthStageBar, {
			props: { stages: [], currentLabel: 'Thu hoạch' },
		});
		expect(withCurrent.getByText('Giai đoạn: Thu hoạch')).toBeTruthy();

		const empty = render(GrowthStageBar, { props: { stages: [] } });
		expect(empty.getByText('Chưa có giai đoạn sinh trưởng.')).toBeTruthy();
	});
});
