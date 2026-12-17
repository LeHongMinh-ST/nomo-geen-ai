import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import ActionTypePicker from '../components/ActionTypePicker.svelte';
import ProductPicker from '../components/ProductPicker.svelte';
import TargetPicker from '../components/TargetPicker.svelte';
import WeatherWindowAdvice from '../components/WeatherWindowAdvice.svelte';
import type { ActionTypeOption, ProductOption, TargetOption } from '../types';

const actions: ActionTypeOption[] = [
	{ value: 'spray', label: 'Phun thuốc', icon: 'vat-tu', description: 'Kiểm tra thuốc và cách ly' },
	{ value: 'water', label: 'Tưới nước', icon: 'tuoi', requiresProduct: false },
];

const targets: TargetOption[] = [
	{ id: 'cai', name: 'Cải ngọt', subtitle: 'Luống 2', icon: 'trong-trot' },
	{ id: 'ca', name: 'Cà chua', subtitle: 'Luống 1', icon: 'trong-trot' },
];

const products: ProductOption[] = [
	{
		id: 'abagreen',
		name: 'AbaGreen 3.6EC',
		activeIngredient: 'Abamectin 3.6%',
		dosageHint: '10–12 ml/bình',
		withdrawalPeriod: '7 ngày',
	},
	{ id: 'npk', name: 'NPK 16-16-8', activeIngredient: 'Đạm – Lân – Kali' },
];

describe('ActionTypePicker', () => {
	it('chọn hành động, phát onselect và khóa khi disabled', async () => {
		const onselect = vi.fn();
		const { getByRole, unmount } = render(ActionTypePicker, {
			props: { options: actions, onselect },
		});
		const spray = getByRole('button', { name: /Phun thuốc/ });
		expect(spray.getAttribute('aria-pressed')).toBe('false');
		await fireEvent.click(spray);
		expect(onselect).toHaveBeenCalledWith('spray', actions[0]);
		unmount();

		const disabled = render(ActionTypePicker, {
			props: { options: actions, disabled: true, onselect },
		});
		expect(disabled.getByRole('button', { name: /Tưới nước/ }).hasAttribute('disabled')).toBe(true);
	});

	it('có loading, lỗi và rỗng', async () => {
		const { getByText, rerender } = render(ActionTypePicker, {
			props: { options: [], loading: true },
		});
		expect(getByText('Đang tải danh sách hành động…')).toBeTruthy();
		await rerender({ loading: false, error: 'Lỗi tải' });
		expect(getByText('Lỗi tải')).toBeTruthy();
		await rerender({ error: undefined, options: [] });
		expect(getByText('Chưa có loại hành động nào.')).toBeTruthy();
	});
});

describe('TargetPicker', () => {
	it('tìm kiếm lọc đối tượng và phát onselect', async () => {
		const onselect = vi.fn();
		const { getByLabelText, getByRole, queryByText } = render(TargetPicker, {
			props: { options: targets, onselect },
		});
		const search = getByLabelText('Tìm đối tượng');
		await fireEvent.input(search, { target: { value: 'cà' } });
		expect(queryByText('Cải ngọt')).toBeNull();
		expect(getByRole('button', { name: /Cà chua/ })).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: /Cà chua/ }));
		expect(onselect).toHaveBeenCalledWith('ca', targets[1]);
	});

	it('gọi onSearch khi parent tự lọc async', async () => {
		const onSearch = vi.fn();
		const { getByLabelText } = render(TargetPicker, {
			props: { options: targets, onSearch },
		});
		await fireEvent.input(getByLabelText('Tìm đối tượng'), { target: { value: 'cà' } });
		expect(onSearch).toHaveBeenCalledWith('cà');
	});

	it('có loading, lỗi/thử lại và không có kết quả', async () => {
		const onRetry = vi.fn();
		const { getByText, getByRole, rerender } = render(TargetPicker, {
			props: { options: targets, loading: true },
		});
		expect(getByText('Đang tải đối tượng…')).toBeTruthy();

		await rerender({ loading: false, error: 'Lỗi tìm đối tượng', onRetry });
		expect(getByText('Lỗi tìm đối tượng')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();

		await rerender({ error: undefined, options: [] });
		expect(getByText('Chưa có đối tượng phù hợp.')).toBeTruthy();
	});
});

describe('ProductPicker', () => {
	it('chọn nguồn kho/chụp nhãn/tìm kiếm, tìm theo hoạt chất và gọi chụp nhãn', async () => {
		const onselect = vi.fn();
		const onSourceChange = vi.fn();
		const onCaptureLabel = vi.fn();
		const { getByRole, getByLabelText, queryByText } = render(ProductPicker, {
			props: { options: products, onselect, onSourceChange, onCaptureLabel },
		});
		await fireEvent.click(getByRole('button', { name: 'Chụp nhãn' }));
		expect(onSourceChange).toHaveBeenCalledWith('label');

		const search = getByLabelText('Tìm vật tư');
		await fireEvent.input(search, { target: { value: 'abamectin' } });
		expect(queryByText('NPK 16-16-8')).toBeNull();
		expect(getByRole('button', { name: /AbaGreen/ })).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: /AbaGreen/ }));
		expect(onselect).toHaveBeenCalledWith('abagreen', products[0]);
	});

	it('nguồn chụp nhãn hiển thị nút chụp và có loading/lỗi/rỗng', async () => {
		const onCaptureLabel = vi.fn();
		const { getByText, getByRole, rerender } = render(ProductPicker, {
			props: {
				options: [],
				source: 'label',
				onCaptureLabel,
				loading: true,
			},
		});
		expect(getByText('Đang tải vật tư…')).toBeTruthy();
		await rerender({ loading: false, source: 'label', options: [], onCaptureLabel });
		await fireEvent.click(getByRole('button', { name: 'Chụp nhãn vật tư' }));
		expect(onCaptureLabel).toHaveBeenCalledOnce();

		await rerender({ source: 'inventory', options: [], onCaptureLabel: undefined });
		expect(getByText('Chưa có vật tư phù hợp.')).toBeTruthy();
	});
});

describe('WeatherWindowAdvice', () => {
	it('hiển thị khung giờ đề xuất và phát callback', async () => {
		const onUseSuggestedTime = vi.fn();
		const { getByText, getByRole } = render(WeatherWindowAdvice, {
			props: {
				advice: {
					tone: 'caution',
					title: 'Có mưa chiều nay',
					detail: 'Dời sang sáng mai.',
					suggestedTimeLabel: 'Sáng mai 18/12 · 06:00–09:00',
					rainProbability: 80,
					wind: 'Nhẹ',
					temperature: '22°C',
				},
				onUseSuggestedTime,
			},
		});
		expect(getByText('Có mưa chiều nay')).toBeTruthy();
		expect(getByText('Dời sang sáng mai.')).toBeTruthy();
		expect(getByText('Sáng mai 18/12 · 06:00–09:00')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Dùng khung giờ đề xuất' }));
		expect(onUseSuggestedTime).toHaveBeenCalledOnce();
	});

	it('loading và lỗi/thử lại', async () => {
		const onRetry = vi.fn();
		const { getByText, getByRole, rerender } = render(WeatherWindowAdvice, {
			props: { loading: true },
		});
		expect(getByText('Đang xem dự báo 24–48 giờ…')).toBeTruthy();
		await rerender({ loading: false, error: 'Không có dự báo', onRetry });
		expect(getByText('Chưa lấy được dự báo thời tiết')).toBeTruthy();
		expect(getByText('Không có dự báo')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();
	});
});
