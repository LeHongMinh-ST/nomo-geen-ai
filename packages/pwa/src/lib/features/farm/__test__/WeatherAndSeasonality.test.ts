import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import SeasonalityPanel from '../components/SeasonalityPanel.svelte';
import WeatherPanel from '../components/WeatherPanel.svelte';
import type { SeasonalityData, WeatherPanelData } from '../types';

const weatherData: WeatherPanelData = {
	communeLabel: 'Xã Uy Nỗ, Đông Anh',
	updatedAtLabel: '15/12/2026 · 06:00',
	current: {
		temperature: '22°C',
		condition: 'Nhiều mây, có mưa chiều',
		icon: 'mua',
		humidity: '78%',
		rainProbability: 80,
		wind: 'Đông Nam 8 km/h',
		uv: '3',
	},
	hourly: [
		{
			timeLabel: '06:00',
			temperature: '20°C',
			condition: 'Mây',
			icon: 'thoi-tiet',
			rainProbability: 10,
		},
		{
			timeLabel: '15:00',
			temperature: '24°C',
			condition: 'Mưa',
			icon: 'mua',
			rainProbability: 80,
		},
	],
	daily: [
		{
			dateLabel: '16/12',
			weekdayLabel: 'Th 4',
			condition: 'Mưa lớn',
			icon: 'mua',
			minTemp: '20°C',
			maxTemp: '25°C',
			rainProbability: 80,
			rainAmountLabel: '35 mm',
		},
	],
	sprayWindows: [
		{
			id: 'sw-1',
			timeLabel: '06:00–08:00',
			quality: 'good',
			label: 'Tốt để phun',
			detail: 'Mưa thấp, gió nhẹ.',
			rainProbability: 10,
		},
		{
			id: 'sw-2',
			timeLabel: '15:00–17:00',
			quality: 'avoid',
			detail: 'Mưa lớn 80%.',
			rainProbability: 80,
		},
	],
	alerts: [
		{
			id: 'a1',
			tone: 'warn',
			title: 'Mưa lớn chiều mai',
			description: 'Hoãn phun thuốc.',
		},
	],
	sourceLabel: 'Dữ liệu dự báo theo xã (mẫu)',
};

const seasonalityData: SeasonalityData = {
	regionLabel: 'Đồng bằng Bắc Bộ',
	currentMonth: 12,
	advice: 'Tết 2027 còn ~50 ngày: gieo rau ngắn ngày kịp (mẫu).',
	months: [
		{
			month: 1,
			label: 'Tháng 1',
			crops: ['Cải ngọt'],
			livestock: ['Giữ ấm chuồng gà'],
			aquaculture: ['Nâng mực nước ao'],
		},
		{ month: 2, label: 'Tháng 2' },
		{
			month: 12,
			label: 'Tháng 12',
			lunarLabel: 'Th 11 âm',
			crops: ['Xà lách', 'Cải chíp'],
			note: 'Ưu tiên rau ngắn ngày kịp Tết.',
			current: true,
		},
	],
	sourceLabel: 'Lịch thời vụ mẫu',
	updatedAtLabel: 'Cập nhật 01/11/2026',
};

describe('WeatherPanel', () => {
	it('hiển thị dự báo theo xã 24h, nguồn, cảnh báo, khung giờ phun và biểu đồ mưa lazy-load', async () => {
		const { getByText, getByRole, findByText } = render(WeatherPanel, {
			props: { data: weatherData },
		});

		expect(getByText('Thời tiết theo xã')).toBeTruthy();
		expect(getByText('Xã Uy Nỗ, Đông Anh')).toBeTruthy();
		expect(getByText('Cập nhật 15/12/2026 · 06:00')).toBeTruthy();
		expect(getByText('22°C')).toBeTruthy();
		expect(getByText('Nhiều mây, có mưa chiều')).toBeTruthy();
		expect(getByText('Độ ẩm 78%')).toBeTruthy();
		expect(getByText('Gió Đông Nam 8 km/h')).toBeTruthy();
		expect(getByText('UV 3')).toBeTruthy();
		expect(getByText('Mưa lớn chiều mai')).toBeTruthy();
		expect(getByText('Dự báo 24 giờ tới')).toBeTruthy();
		expect(getByText('06:00')).toBeTruthy();
		expect(getByText('20°C')).toBeTruthy();
		expect(getByText('Tốt để phun')).toBeTruthy();
		expect(getByText('Không nên phun')).toBeTruthy();
		expect(getByText(/Nguồn: Dữ liệu dự báo theo xã \(mẫu\)/)).toBeTruthy();

		expect(await findByText('Khả năng mưa (%)')).toBeTruthy();
		expect(getByRole('tab', { name: '24 giờ' }).getAttribute('aria-selected')).toBe('true');
		expect(getByRole('tab', { name: '7 ngày' }).getAttribute('aria-selected')).toBe('false');
	});

	it('đổi sang tab 7 ngày hiển thị ngày, khoảng nhiệt độ, lượng mưa', async () => {
		const { getByRole, getByText } = render(WeatherPanel, { props: { data: weatherData } });
		await fireEvent.click(getByRole('tab', { name: '7 ngày' }));
		expect(getByText('Dự báo 7 ngày tới')).toBeTruthy();
		expect(getByText('Th 4')).toBeTruthy();
		expect(getByText(/16\/12 · Mưa lớn/)).toBeTruthy();
		expect(getByText('20°C – 25°C')).toBeTruthy();
		expect(getByText(/Mưa 80% · 35 mm/)).toBeTruthy();
	});

	it('có offline, rỗng từng phần, loading, lỗi/thử lại và rỗng toàn bộ', async () => {
		const onRetry = vi.fn();
		const { getByText, getByRole, rerender } = render(WeatherPanel, {
			props: { data: weatherData, offline: true },
		});
		expect(getByText('Chưa có mạng — đang hiển thị dữ liệu lưu gần nhất.')).toBeTruthy();

		await rerender({
			data: {
				...weatherData,
				current: undefined,
				hourly: [],
				daily: [],
				sprayWindows: [],
				alerts: [],
			},
			offline: false,
		});
		expect(getByText('Dự báo 24 giờ tới')).toBeTruthy();
		expect(getByText('Chưa có dữ liệu dự báo theo giờ.')).toBeTruthy();
		expect(getByText('Chưa có khung giờ phun được đề xuất.')).toBeTruthy();

		await rerender({ loading: true });
		expect(getByText('Đang tải dự báo theo xã…')).toBeTruthy();
		await rerender({ loading: false, error: 'Mất mạng', onRetry });
		expect(getByText('Chưa tải được dự báo thời tiết')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();
		await rerender({ error: undefined, data: null, onRetry: undefined });
		expect(getByText('Chưa có dự báo thời tiết')).toBeTruthy();
	});
});

describe('SeasonalityPanel', () => {
	it('hiển thị thời vụ theo tháng, tháng hiện tại, đổi tháng và phát onselectMonth', async () => {
		const onselectMonth = vi.fn();
		const { getByText, getAllByText, getByRole, queryByText } = render(SeasonalityPanel, {
			props: { data: seasonalityData, onselectMonth },
		});
		expect(getByText('Thời vụ theo tháng')).toBeTruthy();
		expect(getByText('Vùng: Đồng bằng Bắc Bộ')).toBeTruthy();
		expect(getByText(/Tết 2027 còn ~50 ngày/)).toBeTruthy();
		expect(getByText('Tháng hiện tại')).toBeTruthy();
		expect(getAllByText('Th 11 âm').length).toBeGreaterThan(0);
		expect(getByText('Xà lách')).toBeTruthy();
		expect(getByText('Cải chíp')).toBeTruthy();
		expect(getByText('Ghi chú: Ưu tiên rau ngắn ngày kịp Tết.')).toBeTruthy();
		expect(getByText(/Nguồn: Lịch thời vụ mẫu/)).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: /^Tháng 1$/ }));
		expect(onselectMonth).toHaveBeenCalledWith(1);
		expect(getByText('Cải ngọt')).toBeTruthy();
		expect(getByText('Giữ ấm chuồng gà')).toBeTruthy();
		expect(getByText('Nâng mực nước ao')).toBeTruthy();
		expect(queryByText(/Ưu tiên rau ngắn ngày kịp Tết/)).toBeNull();

		await fireEvent.click(getByRole('button', { name: /^Tháng 2$/ }));
		expect(getByText('Chưa có dữ liệu thời vụ cho tháng này.')).toBeTruthy();
	});

	it('có loading, lỗi/thử lại, rỗng và disabled', async () => {
		const onRetry = vi.fn();
		const { getByText, getByRole, rerender } = render(SeasonalityPanel, {
			props: { loading: true },
		});
		expect(getByText('Đang tải lịch thời vụ…')).toBeTruthy();
		await rerender({ loading: false, error: 'Mất mạng', onRetry });
		expect(getByText('Chưa tải được lịch thời vụ')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();
		await rerender({ error: undefined, data: null, onRetry: undefined });
		expect(getByText('Chưa có lịch thời vụ cho vùng này')).toBeTruthy();

		await rerender({ data: seasonalityData, disabled: true });
		expect(getByRole('button', { name: /^Tháng 1$/ }).hasAttribute('disabled')).toBe(true);
	});
});
