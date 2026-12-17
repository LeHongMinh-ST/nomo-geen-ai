import { fireEvent, render, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import HarvestUpcomingList from '../components/HarvestUpcomingList.svelte';
import HarvestUpcomingRow from '../components/HarvestUpcomingRow.svelte';
import TaskItem from '../components/TaskItem.svelte';
import TodayTaskList from '../components/TodayTaskList.svelte';
import type { HarvestUpcomingItem, TodayTask } from '../types';

const waterTask: TodayTask = {
	id: 'task-water',
	timeLabel: '07:00',
	title: 'Tưới cải ngọt',
	action: 'water',
	targetName: 'Cải ngọt · Luống 2',
	domain: 'crop',
	note: 'Đất còn ẩm nhẹ sau sương.',
	status: 'pending',
};

const fertilizeTask: TodayTask = {
	id: 'task-fertilize',
	timeLabel: '08:30',
	title: 'Bón phân NPK cho cà chua',
	action: 'fertilize',
	targetName: 'Cà chua · Luống 1',
	domain: 'crop',
	note: 'Liều gợi ý 20–30 g/gốc.',
	status: 'pending',
};

const doneTask: TodayTask = {
	id: 'task-done',
	timeLabel: '06:30',
	title: 'Cho gà ăn sáng',
	action: 'feed',
	targetName: 'Gà thả vườn · 42 con',
	domain: 'livestock',
	status: 'done',
	doneAt: '06:30',
	doneBy: 'Cô Lan',
};

const harvestItems: HarvestUpcomingItem[] = [
	{
		id: 'h1',
		name: 'Cải ngọt',
		kind: 'crop',
		subtitle: 'Luống 2',
		status: 'safe',
		statusLabel: 'An toàn',
		safeAt: '15/12 07:30',
		metrics: [
			{ label: 'Ngày an toàn', value: '15/12 07:30' },
			{ label: 'Dự kiến', value: '12 kg' },
		],
	},
	{
		id: 'h2',
		name: 'Dưa leo',
		kind: 'crop',
		status: 'waiting',
		statusLabel: 'Đang cách ly · còn 3 ngày',
		metrics: [
			{ label: 'Hết cách ly', value: '18/12 17:30' },
			{ label: 'Dự kiến', value: '20 kg' },
		],
	},
	{
		id: 'h3',
		name: 'Gà thịt',
		kind: 'herd',
		status: 'waiting',
		statusLabel: 'Ngưng thuốc đến 30/12',
		metrics: [
			{ label: 'Bán từ', value: '30/12 17:00' },
			{ label: 'Cân nặng TB', value: '1,6 kg/con' },
		],
	},
	{
		id: 'h4',
		name: 'Trứng gà',
		kind: 'egg',
		status: 'caution',
		statusLabel: 'Cần chú ý',
		metrics: [
			{ label: 'Trứng/ngày', value: '8 quả' },
			{ label: 'Lần thu', value: 'Hôm nay' },
		],
	},
	{
		id: 'h5',
		name: 'Cá rô phi',
		kind: 'fish',
		status: 'caution',
		statusLabel: 'Cần chú ý',
		metrics: [
			{ label: 'Cỡ TB', value: '350 g/con' },
			{ label: 'Dự kiến bán', value: '450–500 g' },
		],
	},
];

describe('TaskItem & TodayTaskList', () => {
	it('việc bón/phun/dùng thuốc chỉ có nút Kiểm tra với AI, không có check ghi thẳng', async () => {
		const onCheckWithAi = vi.fn();
		const onToggleDone = vi.fn();
		const { getByRole, queryByRole, getByText } = render(TaskItem, {
			props: { task: fertilizeTask, onCheckWithAi, onToggleDone },
		});

		expect(getByText('Bón phân NPK cho cà chua')).toBeTruthy();
		expect(getByText('Bón phân')).toBeTruthy();
		expect(getByText('Trồng trọt')).toBeTruthy();
		expect(getByText('Không ghi thẳng nhật ký — mở kiểm tra trước hành động.')).toBeTruthy();
		expect(queryByRole('button', { name: /Đánh dấu đã làm/ })).toBeNull();

		await fireEvent.click(getByRole('button', { name: 'Kiểm tra với AI' }));
		expect(onCheckWithAi).toHaveBeenCalledWith(fertilizeTask);
		expect(onToggleDone).not.toHaveBeenCalled();
	});

	it('việc thường có check 48px và trạng thái đã làm kèm giờ/hoàn tác', async () => {
		const onToggleDone = vi.fn();
		const { getByRole, container } = render(TaskItem, {
			props: { task: waterTask, onToggleDone },
		});
		const check = getByRole('button', { name: 'Đánh dấu đã làm: Tưới cải ngọt' });
		expect(check.className).toContain('size-12');
		expect(check.getAttribute('aria-pressed')).toBe('false');
		expect(container.querySelector('.size-12')).toBeTruthy();
		await fireEvent.click(check);
		expect(onToggleDone).toHaveBeenCalledWith(waterTask);

		const done = render(TaskItem, { props: { task: doneTask, onToggleDone } });
		expect(done.getByText('Đã làm lúc 06:30 · Cô Lan')).toBeTruthy();
		await fireEvent.click(done.getByRole('button', { name: 'Hoàn tác đã làm: Cho gà ăn sáng' }));
		expect(onToggleDone).toHaveBeenCalledTimes(2);
	});

	it('danh sách việc có loading, lỗi/thử lại, offline và rỗng', async () => {
		const onRetry = vi.fn();
		const onAddTask = vi.fn();
		const { getByText, getByRole, rerender } = render(TodayTaskList, {
			props: { tasks: [], loading: true },
		});
		expect(getByText('Đang tải việc hôm nay…')).toBeTruthy();

		await rerender({ loading: false, error: 'Mất mạng', onRetry });
		expect(getByText('Chưa tải được việc hôm nay')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();

		await rerender({ error: undefined, tasks: [], offline: true, onRetry: undefined, onAddTask });
		expect(
			getByText('Chưa có mạng — dữ liệu vẫn xem được, thao tác mới sẽ chờ đồng bộ.'),
		).toBeTruthy();
		expect(getByText('Hôm nay chưa có việc nào')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thêm nhắc việc' }));
		expect(onAddTask).toHaveBeenCalledOnce();
	});
});

describe('HarvestUpcomingRow & HarvestUpcomingList', () => {
	it('hiển thị đủ loại rau/đàn/trứng/cá, trạng thái an toàn và 2 chỉ số chính', () => {
		const { getByText, getAllByText } = render(HarvestUpcomingList, {
			props: { items: harvestItems },
		});
		expect(getByText('Cải ngọt')).toBeTruthy();
		expect(getByText('Dưa leo')).toBeTruthy();
		expect(getByText('Gà thịt')).toBeTruthy();
		expect(getByText('Trứng gà')).toBeTruthy();
		expect(getByText('Cá rô phi')).toBeTruthy();
		expect(getAllByText('Rau').length).toBeGreaterThan(0);
		expect(getByText('Đàn')).toBeTruthy();
		expect(getByText('Trứng')).toBeTruthy();
		expect(getByText('Cá')).toBeTruthy();
		expect(getByText('An toàn')).toBeTruthy();
		expect(getAllByText('Đang cách ly · còn 3 ngày').length).toBeGreaterThan(0);
		expect(getByText('15/12 07:30')).toBeTruthy();
		expect(getByText('12 kg')).toBeTruthy();
		expect(getByText('Ngày an toàn sớm nhất: 15/12 07:30')).toBeTruthy();
	});

	it('chỉ hiển thị tối đa 2 chỉ số, có thể chọn dòng và có trạng thái rỗng/lỗi/loading', async () => {
		const onselect = vi.fn();
		const row = render(HarvestUpcomingRow, {
			props: {
				item: {
					id: 'h9',
					name: 'Cải thìa',
					kind: 'crop',
					status: 'safe',
					metrics: [
						{ label: 'M1', value: '1' },
						{ label: 'M2', value: '2' },
						{ label: 'M3', value: '3' },
					],
				},
				onselect,
			},
		});
		expect(row.queryByText('M3')).toBeNull();
		await fireEvent.click(row.getByRole('button'));
		expect(onselect).toHaveBeenCalledWith(expect.objectContaining({ id: 'h9' }));

		const list = render(HarvestUpcomingList, { props: { items: [] } });
		expect(within(list.container).getByText('Chưa có gì sắp thu hoạch')).toBeTruthy();

		const onRetry = vi.fn();
		await list.rerender({ items: [], loading: true });
		expect(list.getByText('Đang tải danh sách sắp thu hoạch…')).toBeTruthy();
		await list.rerender({ loading: false, error: 'Mất mạng', onRetry });
		expect(list.getByText('Chưa tải được danh sách sắp thu hoạch')).toBeTruthy();
		await fireEvent.click(list.getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();
	});
});
