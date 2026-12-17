import { fireEvent, render, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import FarmSummaryCard from '../components/FarmSummaryCard.svelte';
import UtilityLibrarySheet from '../components/UtilityLibrarySheet.svelte';
import UtilityShortcutGrid from '../components/UtilityShortcutGrid.svelte';
import WeatherAlertBanner from '../components/WeatherAlertBanner.svelte';
import type { FarmSummaryData, UtilityGroup, UtilityShortcut, WeatherAlertData } from '../types';

const farm: FarmSummaryData = {
	name: 'Vườn nhà cô Lan',
	description: 'Vườn · chuồng · ao sau nhà',
	locationLabel: 'Uy Nỗ, Đông Anh',
	healthScore: 82,
	healthLabel: 'Tốt',
	healthSource: 'Tổng hợp từ nhật ký',
	weather: {
		summary: 'Nhiều mây, mưa chiều mai',
		temperature: '22°C',
		humidity: '78%',
		rainProbability: 80,
		icon: 'mua',
	},
	counts: [
		{ label: 'loại cây', value: 6, icon: 'trong-trot' },
		{ label: 'con', value: 46, icon: 'ga' },
		{ label: 'ao cá', value: 1, icon: 'ao-nuoc' },
	],
	domains: ['crop', 'livestock', 'aqua'],
};

const alert: WeatherAlertData = {
	tone: 'warn',
	title: 'Mưa lớn chiều mai 16/12 (80%)',
	description: 'Hoãn phun thuốc; khơi rãnh ao.',
	timing: 'Dự báo 15:00–19:00',
	actions: ['Hoãn phun thuốc nếu chưa phun', 'Khơi rãnh thoát nước quanh ao'],
};

const groups: UtilityGroup[] = [
	{ id: 'crop', label: 'Trồng trọt' },
	{ id: 'herd', label: 'Chăn nuôi & thủy sản' },
];

const shortcuts: UtilityShortcut[] = [
	{ id: 'u1', label: 'Chẩn đoán ảnh', icon: 'may-anh', groupId: 'crop' },
	{ id: 'u2', label: 'Đọc nhãn', icon: 'vat-tu', groupId: 'crop' },
	{ id: 'u3', label: 'Sổ đàn', icon: 'ga', groupId: 'herd', badge: 2 },
	{ id: 'u4', label: 'Hỏi AI', icon: 'sparkle', groupId: 'herd' },
];

describe('FarmSummaryCard', () => {
	it('hiển thị tên trang trại, số cây/con/ao, điểm sức khỏe, thời tiết, chip lĩnh vực và phát callback', async () => {
		const onDomainSelect = vi.fn();
		const onOpen = vi.fn();
		const { getByText, getByRole } = render(FarmSummaryCard, {
			props: { farm, onDomainSelect, onOpen },
		});

		expect(getByText('Vườn nhà cô Lan')).toBeTruthy();
		expect(getByText('Vườn · chuồng · ao sau nhà')).toBeTruthy();
		expect(getByText('82')).toBeTruthy();
		expect(getByText('Tốt')).toBeTruthy();
		expect(getByText('Nhiều mây, mưa chiều mai')).toBeTruthy();
		expect(getByText('Mưa 80%')).toBeTruthy();
		expect(getByText('6')).toBeTruthy();
		expect(getByText('loại cây')).toBeTruthy();
		expect(getByText('46')).toBeTruthy();
		expect(getByText('ao cá')).toBeTruthy();

		const filters = getByRole('group', { name: 'Lọc theo lĩnh vực' });
		expect(within(filters).getByRole('button', { name: 'Tất cả' })).toBeTruthy();
		await fireEvent.click(within(filters).getByRole('button', { name: 'Chăn nuôi' }));
		expect(onDomainSelect).toHaveBeenCalledWith('livestock');

		await fireEvent.click(getByRole('button', { name: 'Xem chi tiết' }));
		expect(onOpen).toHaveBeenCalledOnce();
	});

	it('hiển thị biến thể chưa khai báo và gọi onStartOnboarding', async () => {
		const onStartOnboarding = vi.fn();
		const { getByText, getByRole } = render(FarmSummaryCard, {
			props: { unregistered: true, onStartOnboarding },
		});
		expect(getByText('Khai báo vườn, chuồng, ao để AI tư vấn chính xác hơn')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Bắt đầu khai báo' }));
		expect(onStartOnboarding).toHaveBeenCalledOnce();
	});

	it('có trạng thái loading, lỗi/thử lại và rỗng', async () => {
		const onRetry = vi.fn();
		const { getByText, getByRole, rerender } = render(FarmSummaryCard, {
			props: { loading: true },
		});
		expect(getByText('Đang tải thông tin trang trại…')).toBeTruthy();

		await rerender({ loading: false, error: 'Mất mạng', onRetry });
		expect(getByText('Chưa tải được thông tin trang trại')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();

		const onStart = vi.fn();
		await rerender({
			error: undefined,
			farm: null,
			onRetry: undefined,
			onStartOnboarding: onStart,
		});
		expect(getByText('Chưa có thông tin trang trại')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Bắt đầu khai báo' }));
		expect(onStart).toHaveBeenCalledOnce();
	});
});

describe('WeatherAlertBanner', () => {
	it('hiển thị cảnh báo, việc nên làm, CTA xem chi tiết và đóng', async () => {
		const onOpen = vi.fn();
		const onDismiss = vi.fn();
		const { getByText, getByRole } = render(WeatherAlertBanner, {
			props: { alert, dismissible: true, onOpen, onDismiss },
		});
		expect(getByText('Mưa lớn chiều mai 16/12 (80%)')).toBeTruthy();
		expect(getByText(/Dự báo 15:00–19:00/)).toBeTruthy();
		expect(getByText('Khơi rãnh thoát nước quanh ao')).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Xem chi tiết' }));
		expect(onOpen).toHaveBeenCalledWith(alert);
		await fireEvent.click(getByRole('button', { name: 'Đóng thông báo' }));
		expect(onDismiss).toHaveBeenCalledWith(alert);
	});

	it('có trạng thái loading, lỗi/thử lại và rỗng', async () => {
		const onRetry = vi.fn();
		const { getByText, getByRole, rerender } = render(WeatherAlertBanner, {
			props: { loading: true },
		});
		expect(getByText('Đang tải cảnh báo thời tiết…')).toBeTruthy();

		await rerender({ loading: false, error: 'Không lấy được dữ liệu', onRetry });
		expect(getByText('Không lấy được dữ liệu')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();

		await rerender({ error: undefined, alert: null, emptyMessage: 'Không có cảnh báo.' });
		expect(getByText('Không có cảnh báo.')).toBeTruthy();
	});
});

describe('UtilityShortcutGrid & UtilityLibrarySheet', () => {
	it('lưới giới hạn maxVisible, lọc theo nhóm, có ô Tất cả và phát onSelect/onOpenAll', async () => {
		const onSelect = vi.fn();
		const onOpenAll = vi.fn();
		const onGroupSelect = vi.fn();
		const many = [
			...shortcuts,
			{ id: 'u5', label: 'Thời tiết', icon: 'thoi-tiet' as const, groupId: 'crop' },
			{ id: 'u6', label: 'Nhật ký', icon: 'nhat-ky' as const, groupId: 'crop' },
		];
		const { getByRole, queryByRole } = render(UtilityShortcutGrid, {
			props: { items: many, groups, maxVisible: 3, onSelect, onOpenAll, onGroupSelect },
		});

		expect(getByRole('button', { name: 'Chẩn đoán ảnh' })).toBeTruthy();
		expect(queryByRole('button', { name: 'Hỏi AI' })).toBeNull();

		await fireEvent.click(getByRole('button', { name: 'Chẩn đoán ảnh' }));
		expect(onSelect).toHaveBeenCalledWith(many[0]);

		await fireEvent.click(getByRole('button', { name: 'Mở thư viện tiện ích' }));
		expect(onOpenAll).toHaveBeenCalledOnce();

		await fireEvent.click(getByRole('button', { name: 'Chăn nuôi & thủy sản' }));
		expect(onGroupSelect).toHaveBeenCalledWith('herd');
		expect(getByRole('button', { name: /Sổ đàn/ })).toBeTruthy();
		expect(queryByRole('button', { name: 'Chẩn đoán ảnh' })).toBeNull();
	});

	it('lưới có loading, lỗi/thử lại và rỗng', async () => {
		const onRetry = vi.fn();
		const { getByText, getByRole, rerender } = render(UtilityShortcutGrid, {
			props: { items: [], loading: true },
		});
		expect(getByText('Đang tải tiện ích…')).toBeTruthy();

		await rerender({ loading: false, error: 'Mất mạng', onRetry });
		expect(getByText('Chưa tải được tiện ích')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();

		await rerender({ error: undefined, items: [], onRetry: undefined });
		expect(getByText('Chưa có tiện ích nào.')).toBeTruthy();
	});

	it('thư viện tiện ích chia nhóm, tìm kiếm và chọn phát onselect', async () => {
		const onselect = vi.fn();
		const { getByLabelText, getByRole, queryByText, getByText } = render(UtilityLibrarySheet, {
			props: { open: true, items: shortcuts, groups, onselect },
		});

		expect(getByText('Trồng trọt')).toBeTruthy();
		expect(getByText('Chăn nuôi & thủy sản')).toBeTruthy();

		await fireEvent.input(getByLabelText('Tìm tiện ích'), { target: { value: 'Sổ đàn' } });
		expect(getByRole('button', { name: /Sổ đàn/ })).toBeTruthy();
		expect(queryByText('Chẩn đoán ảnh')).toBeNull();

		await fireEvent.click(getByRole('button', { name: /Sổ đàn/ }));
		expect(onselect).toHaveBeenCalledWith(shortcuts[2]);
	});

	it('vô hiệu nút chọn khi không có callback onselect', () => {
		const { getByRole } = render(UtilityLibrarySheet, {
			props: { open: true, items: shortcuts, groups },
		});
		expect(getByRole('button', { name: /Sổ đàn/ }).hasAttribute('disabled')).toBe(true);
	});
});
