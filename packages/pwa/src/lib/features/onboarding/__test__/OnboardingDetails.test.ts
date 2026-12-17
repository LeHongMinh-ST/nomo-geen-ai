import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import CropDetailForm from '../components/CropDetailForm.svelte';
import GoalSelector from '../components/GoalSelector.svelte';
import HerdDetailForm from '../components/HerdDetailForm.svelte';
import OnboardingCompleteCard from '../components/OnboardingCompleteCard.svelte';
import PondDetailForm from '../components/PondDetailForm.svelte';
import ProductionDetailForm from '../components/ProductionDetailForm.svelte';
import SensitiveGroupSelector from '../components/SensitiveGroupSelector.svelte';
import type { CropDetailValue, ProductionUnitDraft } from '../types';

const crop: CropDetailValue = {
	area: null,
	areaUnit: 'm²',
	plantCount: null,
	startDate: '',
	stage: '',
	note: '',
};

describe('CropDetailForm', () => {
	it('phát diện tích theo đơn vị, số cây, giai đoạn và ghi chú', async () => {
		const onchange = vi.fn();
		const { getByLabelText, getByRole, getByText } = render(CropDetailForm, {
			props: { value: crop, onchange },
		});
		expect(getByText('Diện tích')).toBeTruthy();
		await fireEvent.input(getByLabelText('Diện tích'), { target: { value: '20' } });
		expect(onchange).toHaveBeenLastCalledWith(
			expect.objectContaining({ area: 20, areaUnit: 'm²' }),
		);

		await fireEvent.input(getByLabelText('Số gốc / số cây'), { target: { value: '30' } });
		expect(onchange).toHaveBeenLastCalledWith(expect.objectContaining({ plantCount: 30 }));

		await fireEvent.click(getByRole('button', { name: /Giai đoạn/ }));
		await fireEvent.click(getByRole('option', { name: 'Sinh trưởng' }));
		expect(onchange).toHaveBeenLastCalledWith(expect.objectContaining({ stage: 'vegetative' }));

		await fireEvent.input(getByLabelText('Ghi chú'), { target: { value: 'Giống Rado' } });
		expect(onchange).toHaveBeenLastCalledWith(expect.objectContaining({ note: 'Giống Rado' }));
	});
});

describe('HerdDetailForm', () => {
	it('chọn mục đích, số con, vắc-xin và hiện ghi chú vắc-xin', async () => {
		const onchange = vi.fn();
		const { getByRole, getByLabelText, getByText } = render(HerdDetailForm, {
			props: { onchange },
		});
		await fireEvent.click(getByRole('button', { name: 'Trứng' }));
		expect(onchange).toHaveBeenLastCalledWith(expect.objectContaining({ purpose: 'eggs' }));

		await fireEvent.input(getByLabelText('Số con'), { target: { value: '30' } });
		expect(onchange).toHaveBeenLastCalledWith(expect.objectContaining({ headCount: 30 }));

		await fireEvent.click(getByRole('switch', { name: /Đã tiêm vắc-xin/ }));
		expect(getByLabelText('Vắc-xin đã tiêm (nếu có)')).toBeTruthy();
		await fireEvent.input(getByLabelText('Vắc-xin đã tiêm (nếu có)'), {
			target: { value: 'Newcastle' },
		});
		expect(onchange).toHaveBeenLastCalledWith(
			expect.objectContaining({ vaccinated: true, vaccineNote: 'Newcastle' }),
		);
		expect(getByText('Ngày tuổi hiện tại')).toBeTruthy();
	});
});

describe('PondDetailForm', () => {
	it('chọn loại ao, tính thể tích nước ước tính và phát sự kiện', async () => {
		const onchange = vi.fn();
		const { getByLabelText, getByRole, getByText } = render(PondDetailForm, {
			props: { onchange },
		});
		await fireEvent.input(getByLabelText('Diện tích mặt nước'), { target: { value: '100' } });
		await fireEvent.input(getByLabelText('Độ sâu nước trung bình'), { target: { value: '1.5' } });
		expect(getByText('Thể tích nước ước tính: 150 m³')).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: /Loại ao\/bể/ }));
		await fireEvent.click(getByRole('option', { name: 'Bể bạt' }));
		expect(onchange).toHaveBeenLastCalledWith(expect.objectContaining({ pondType: 'liner' }));

		await fireEvent.click(getByRole('switch', { name: 'Có sục khí' }));
		expect(onchange).toHaveBeenLastCalledWith(expect.objectContaining({ aerated: true }));
	});
});

describe('ProductionDetailForm', () => {
	it('hiển thị form điều kiện theo domain và giữ tiến độ mục', async () => {
		const onchange = vi.fn();
		const unit: ProductionUnitDraft = {
			id: 'u1',
			domain: 'crop',
			speciesId: 'cai_ngot',
			label: 'Cải ngọt',
			crop,
		};
		const { getByText, getByLabelText, rerender } = render(ProductionDetailForm, {
			props: { unit, index: 1, total: 2, onchange },
		});
		expect(getByText('Mục 1/2')).toBeTruthy();
		expect(getByLabelText('Diện tích')).toBeTruthy();

		await rerender({ unit: { ...unit, domain: 'herd', label: 'Gà ta' }, index: 2 });
		expect(getByText('Mục 2/2')).toBeTruthy();
		expect(getByLabelText('Số con')).toBeTruthy();

		await rerender({ unit: { ...unit, domain: 'pond', label: 'Ao cá' } });
		expect(getByLabelText('Loại ao/bể')).toBeTruthy();
	});
});

describe('GoalSelector & SensitiveGroupSelector', () => {
	it('chọn nhiều mục tiêu, có ghi chú hữu cơ và phát thay đổi', async () => {
		const onchange = vi.fn();
		const { getByRole, getByText } = render(GoalSelector, { props: { onchange } });
		await fireEvent.click(getByRole('button', { name: 'Thực phẩm sạch cho gia đình' }));
		await fireEvent.click(getByRole('button', { name: 'Canh tác hữu cơ' }));
		expect(onchange).toHaveBeenLastCalledWith(['family_food', 'organic']);
		expect(getByText(/không phải chứng nhận hữu cơ/)).toBeTruthy();
	});

	it('chọn nhóm người cần chú ý', async () => {
		const onchange = vi.fn();
		const { getByRole } = render(SensitiveGroupSelector, { props: { onchange } });
		await fireEvent.click(getByRole('checkbox', { name: /Có trẻ nhỏ/ }));
		expect(onchange).toHaveBeenLastCalledWith(['children']);
		await fireEvent.click(getByRole('checkbox', { name: /Có người cao tuổi/ }));
		expect(onchange).toHaveBeenLastCalledWith(['children', 'elderly']);
	});
});

describe('OnboardingCompleteCard', () => {
	it('hiển thị tổng quan, lịch 30 ngày đầu và CTA dạng liên kết', async () => {
		const { getByRole, getByText } = render(OnboardingCompleteCard, {
			props: {
				farmName: 'Vườn nhà cô Lan',
				locationLabel: 'Uy Nỗ, Hà Nội',
				regionLabel: 'Vùng Đồng bằng Bắc Bộ',
				summary: [{ label: 'Cây trồng', value: '2' }],
				tasks: [{ id: 't1', label: 'Tưới luống cải', timeLabel: '16/12 17:00' }],
				scheduleHref: '/farm/schedule',
				homeHref: '/home',
			},
		});
		expect(getByText('Trang trại Vườn nhà cô Lan đã sẵn sàng')).toBeTruthy();
		expect(getByText('Uy Nỗ, Hà Nội')).toBeTruthy();
		expect(getByText('Tưới luống cải')).toBeTruthy();
		expect(getByRole('link', { name: 'Xem lịch chăm sóc' }).getAttribute('href')).toBe(
			'/farm/schedule',
		);
		expect(getByRole('link', { name: 'Về Trang chủ' }).getAttribute('href')).toBe('/home');
	});

	it('hỗ trợ callback khi không dùng href và trạng thái loading', async () => {
		const onViewSchedule = vi.fn();
		const onGoHome = vi.fn();
		const { getByRole, getByText, rerender } = render(OnboardingCompleteCard, {
			props: { farmName: 'Nhà cô Lan', loading: true, tasks: [] },
		});
		expect(getByText('Đang hoàn tất khai báo…')).toBeTruthy();
		await rerender({ loading: false, onViewSchedule, onGoHome });
		await fireEvent.click(getByRole('button', { name: 'Xem lịch chăm sóc' }));
		await fireEvent.click(getByRole('button', { name: 'Về Trang chủ' }));
		expect(onViewSchedule).toHaveBeenCalledOnce();
		expect(onGoHome).toHaveBeenCalledOnce();
	});
});
