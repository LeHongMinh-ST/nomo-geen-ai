import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import CareTemplateCard from '../components/CareTemplateCard.svelte';
import ReminderCard from '../components/ReminderCard.svelte';
import ReminderForm from '../components/ReminderForm.svelte';
import TemplateTimeline from '../components/TemplateTimeline.svelte';
import WeatherRescheduleCard from '../components/WeatherRescheduleCard.svelte';
import WeeklyHealthSummary from '../components/WeeklyHealthSummary.svelte';
import type {
	CareTemplateData,
	ReminderData,
	RescheduleProposal,
	TemplateTask,
	WeeklyHealthData,
} from '../types';

const aiReminder: ReminderData = {
	id: 'rem-1',
	title: 'Bón thúc NPK cho cà chua',
	kind: 'free',
	status: 'upcoming',
	targetName: 'Cà chua · Luống 1',
	timeLabel: '07:00',
	dateLabel: '17/12',
	repeatLabel: 'Một lần',
	requiresAiCheck: true,
	note: 'Mở kiểm tra trước hành động khi đến giờ.',
};

const freeReminder: ReminderData = {
	id: 'rem-2',
	title: 'Tưới cải ngọt',
	kind: 'template',
	status: 'upcoming',
	targetName: 'Cải ngọt · Luống 2',
	timeLabel: '06:30',
	repeatLabel: 'Hằng ngày',
	skipWhenRain: true,
};

const doneReminder: ReminderData = {
	...freeReminder,
	id: 'rem-3',
	status: 'done',
	doneAtLabel: 'Đã làm lúc 06:30',
};

const rainSkippedReminder: ReminderData = {
	...freeReminder,
	id: 'rem-4',
	status: 'skipped_rain',
	rainSkippedReason: 'Dự báo mưa 80% lúc 17:00.',
};

const proposal: RescheduleProposal = {
	id: 'res-1',
	reminderTitle: 'Tưới cải ngọt · 16/12 15:00',
	reason: 'Chiều mai 16/12 có mưa lớn 80%, đất sẽ đủ ẩm.',
	currentTimeLabel: '16/12 15:00',
	suggestedTimeLabel: '17/12 06:30',
	status: 'proposed',
};

const template: CareTemplateData = {
	id: 'tpl-1',
	name: 'Rau ăn lá 25–40 ngày',
	kindLabel: 'Cây trồng · Rau ăn lá',
	regionLabel: 'Đồng bằng Bắc Bộ',
	description: '4 giai đoạn · 14 việc.',
	durationLabel: '25–40 ngày',
	taskCount: 14,
	status: 'approved',
	sourceLabel: 'Bộ NN & PTNT / Cục Trồng trọt (mẫu)',
	approvedBy: 'Chuyên gia khuyến nông vùng',
	approvedAtLabel: '01/11/2026',
};

const taskList: TemplateTask[] = [
	{
		id: 'tt-1',
		title: 'Gieo hạt',
		dayOffset: 0,
		stage: 'Gieo trồng',
		done: true,
	},
	{
		id: 'tt-2',
		title: 'Tưới lần đầu',
		dayOffset: 1,
		stage: 'Cây con',
	},
	{
		id: 'tt-3',
		title: 'Bón thúc hữu cơ',
		dayOffset: 10,
		stage: 'Phát triển lá',
		requiresAiCheck: true,
	},
	{
		id: 'tt-4',
		title: 'Tỉa lá già',
		dayLabel: 'Ngày 20 sau trồng',
		stage: 'Phát triển lá',
		skipped: true,
	},
];

const weekly: WeeklyHealthData = {
	weekLabel: 'Tuần này · 09–15/12',
	lines: ['Đã ghi 9 hoạt động.', 'Cải ngọt qua kiểm tra trước thu hoạch.'],
	score: 82,
	scoreLabel: 'Điểm sức khỏe tuần',
	deltaLabel: '+6 so với tuần trước',
	highlights: [
		{ label: 'Nhật ký đầy đủ', value: '95%', tone: 'safe' },
		{ label: 'Cần xem lại', value: '1 cảnh báo', tone: 'warn' },
	],
	sourceLabel: 'Tổng hợp từ nhật ký mẫu.',
};

describe('ReminderCard', () => {
	it('phân biệt theo quy trình/tự do, lặp lại, giờ, tự bỏ qua khi mưa và AI check', async () => {
		const onCheckWithAi = vi.fn();
		const onToggleDone = vi.fn();
		const onEdit = vi.fn();
		const onSkip = vi.fn();
		const ai = render(ReminderCard, {
			props: { reminder: aiReminder, onCheckWithAi, onToggleDone, onEdit, onSkip },
		});
		expect(ai.getByText('Tự do')).toBeTruthy();
		expect(ai.getByText('Một lần', { exact: false })).toBeTruthy();
		expect(ai.getByText('17/12')).toBeTruthy();
		expect(ai.queryByRole('button', { name: 'Đánh dấu đã làm' })).toBeNull();
		await fireEvent.click(ai.getByRole('button', { name: 'Kiểm tra với AI' }));
		expect(onCheckWithAi).toHaveBeenCalledWith(aiReminder);
		expect(onToggleDone).not.toHaveBeenCalled();
		ai.unmount();

		const free = render(ReminderCard, {
			props: { reminder: freeReminder, onToggleDone, onEdit, onSkip },
		});
		expect(free.getByText('Theo quy trình')).toBeTruthy();
		expect(free.getByText(/Tự bỏ qua khi trời mưa/)).toBeTruthy();
		expect(free.getByText('06:30')).toBeTruthy();
		await fireEvent.click(free.getByRole('button', { name: 'Đánh dấu đã làm' }));
		await fireEvent.click(free.getByRole('button', { name: 'Bỏ qua lần này' }));
		await fireEvent.click(free.getByRole('button', { name: 'Sửa' }));
		expect(onToggleDone).toHaveBeenCalledWith(freeReminder);
		expect(onSkip).toHaveBeenCalledWith(freeReminder);
		expect(onEdit).toHaveBeenCalledWith(freeReminder);
	});

	it('hiển thị trạng thái đã làm, tự bỏ qua vì mưa và đang tắt', async () => {
		const onToggleDone = vi.fn();
		const done = render(ReminderCard, { props: { reminder: doneReminder, onToggleDone } });
		expect(done.getByText('Đã làm lúc 06:30')).toBeTruthy();
		await fireEvent.click(done.getByRole('button', { name: 'Hoàn tác' }));
		expect(onToggleDone).toHaveBeenCalledWith(doneReminder);

		const skipped = render(ReminderCard, { props: { reminder: rainSkippedReminder } });
		expect(skipped.getByText('Tự bỏ qua vì mưa')).toBeTruthy();
		expect(skipped.getByText('Dự báo mưa 80% lúc 17:00.')).toBeTruthy();

		const disabled = render(ReminderCard, {
			props: { reminder: { ...freeReminder, enabled: false } },
		});
		expect(disabled.getByText('Đang tắt')).toBeTruthy();
	});
});

describe('ReminderForm', () => {
	it('bắt buộc việc và giờ HH:MM, phát đủ trường đã chọn', async () => {
		const onSubmit = vi.fn();
		const { getByRole, getByLabelText, getByText, rerender } = render(ReminderForm, {
			props: { onSubmit },
		});
		await fireEvent.click(getByRole('button', { name: 'Lưu nhắc việc' }));
		expect(getByText('Nhập việc cần nhắc.')).toBeTruthy();
		expect(getByText('Nhập giờ hợp lệ theo dạng HH:MM (ví dụ 06:30).')).toBeTruthy();
		expect(onSubmit).not.toHaveBeenCalled();

		await fireEvent.input(getByLabelText(/Việc cần nhắc/), { target: { value: 'Tưới cải' } });
		await fireEvent.input(getByLabelText(/Giờ nhắc/), { target: { value: '25:00' } });
		await fireEvent.click(getByRole('button', { name: 'Lưu nhắc việc' }));
		expect(getByText('Nhập giờ hợp lệ theo dạng HH:MM (ví dụ 06:30).')).toBeTruthy();

		await fireEvent.click(getByRole('tab', { name: 'Theo quy trình' }));
		expect(getByText('Chỉ sinh nhắc từ quy trình mẫu đã duyệt của vùng.')).toBeTruthy();
		await fireEvent.input(getByLabelText(/Giờ nhắc/), { target: { value: '06:30' } });
		await fireEvent.click(getByRole('switch', { name: /Tự bỏ qua khi trời mưa/ }));
		await fireEvent.click(getByRole('button', { name: 'Lưu nhắc việc' }));
		expect(onSubmit).toHaveBeenCalledWith({
			title: 'Tưới cải',
			targetName: undefined,
			kind: 'template',
			repeat: 'none',
			time: '06:30',
			skipWhenRain: true,
			remindHousehold: false,
			note: undefined,
		});

		await rerender({ error: 'Không lưu được', offline: true, saving: false, onCancel: vi.fn() });
		expect(getByRole('button', { name: 'Hủy' })).toBeTruthy();
	});

	it('đồng bộ lại form khi recordId đổi dù đã mount', async () => {
		const { getByLabelText, rerender } = render(ReminderForm, {
			props: {
				recordId: 'rem-1',
				initial: { title: 'Tưới cải', time: '06:30' },
			},
		});
		expect((getByLabelText(/Việc cần nhắc/) as HTMLInputElement).value).toBe('Tưới cải');
		await rerender({
			recordId: 'rem-2',
			initial: { title: 'Bón cà chua', time: '17:00' },
		});
		expect((getByLabelText(/Việc cần nhắc/) as HTMLInputElement).value).toBe('Bón cà chua');
		expect((getByLabelText(/Giờ nhắc/) as HTMLInputElement).value).toBe('17:00');
	});

	it('có trạng thái lỗi, offline, đang lưu và nút hủy', async () => {
		const onCancel = vi.fn();
		const { getByText, getByRole } = render(ReminderForm, {
			props: {
				initial: { title: 'Tưới cải', time: '06:30' },
				error: 'Không lưu được',
				offline: true,
				onCancel,
			},
		});
		expect(getByText('Không lưu được')).toBeTruthy();
		expect(getByText('Chưa có mạng — nhắc việc sẽ chờ đồng bộ khi có mạng.')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Hủy' }));
		expect(onCancel).toHaveBeenCalledOnce();
	});
});

describe('WeatherRescheduleCard', () => {
	it('chỉ đề xuất dời lịch, không tự dời và phát accept/keep khi người dùng chọn', async () => {
		const onAccept = vi.fn();
		const onKeep = vi.fn();
		const { getByText, getByRole } = render(WeatherRescheduleCard, {
			props: { proposal, onAccept, onKeep },
		});
		expect(onAccept).not.toHaveBeenCalled();
		expect(onKeep).not.toHaveBeenCalled();
		expect(getByText('Chỉ đề xuất — chưa tự dời')).toBeTruthy();
		expect(
			getByText('Thời tiết chỉ đề xuất dời lịch. Lịch cũ vẫn giữ nguyên cho đến khi bạn xác nhận.'),
		).toBeTruthy();
		expect(getByText('Chiều mai 16/12 có mưa lớn 80%, đất sẽ đủ ẩm.')).toBeTruthy();
		expect(getByText('16/12 15:00')).toBeTruthy();
		expect(getByText('17/12 06:30')).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Dời sang 17/12 06:30' }));
		await fireEvent.click(getByRole('button', { name: 'Giữ lịch cũ' }));
		expect(onAccept).toHaveBeenCalledWith(proposal);
		expect(onKeep).toHaveBeenCalledWith(proposal);
	});

	it('hiển thị trạng thái đã dời/giữ/hết hiệu lực và loading/error/empty', async () => {
		const accepted = render(WeatherRescheduleCard, {
			props: { proposal: { ...proposal, status: 'accepted' } },
		});
		expect(accepted.getByText('Đã dời lịch theo lựa chọn của bạn')).toBeTruthy();
		expect(accepted.queryByRole('button')).toBeNull();

		const kept = render(WeatherRescheduleCard, {
			props: { proposal: { ...proposal, status: 'kept' } },
		});
		expect(kept.getByText('Đã giữ lịch cũ')).toBeTruthy();

		const expired = render(WeatherRescheduleCard, {
			props: { proposal: { ...proposal, status: 'expired' } },
		});
		expect(expired.getByText('Đề xuất dời lịch đã hết hiệu lực')).toBeTruthy();

		const onRetry = vi.fn();
		const empty = render(WeatherRescheduleCard, { props: { proposal: null } });
		expect(empty.getByText('Không có đề xuất dời lịch nào.')).toBeTruthy();
		await empty.rerender({ proposal: null, loading: true });
		expect(empty.getByText('Đang kiểm tra thời tiết cho lịch này…')).toBeTruthy();
		await empty.rerender({ loading: false, error: 'Mất mạng', onRetry });
		expect(empty.getByText('Chưa lấy được đề xuất dời lịch')).toBeTruthy();
		await fireEvent.click(empty.getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();
	});
});

describe('CareTemplateCard & TemplateTimeline', () => {
	it('quy trình mẫu ghi nguồn/ngày duyệt, trạng thái duyệt và phát callback', async () => {
		const onViewTimeline = vi.fn();
		const onApply = vi.fn();
		const { getByText, getByRole, rerender } = render(CareTemplateCard, {
			props: { template, onViewTimeline, onApply },
		});
		expect(getByText('Rau ăn lá 25–40 ngày')).toBeTruthy();
		expect(getByText('Đã duyệt')).toBeTruthy();
		expect(getByText('14 việc')).toBeTruthy();
		expect(getByText('Bộ NN & PTNT / Cục Trồng trọt (mẫu)')).toBeTruthy();
		expect(getByText('Chuyên gia khuyến nông vùng')).toBeTruthy();
		expect(getByText('01/11/2026')).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Xem lịch mẫu' }));
		await fireEvent.click(getByRole('button', { name: 'Áp dụng quy trình' }));
		expect(onViewTimeline).toHaveBeenCalledWith(template);
		expect(onApply).toHaveBeenCalledWith(template);

		await rerender({
			template: { ...template, status: 'pending', statusLabel: undefined },
			onViewTimeline,
			onApply,
		});
		expect(getByText('Chờ duyệt')).toBeTruthy();

		const onRetry = vi.fn();
		await rerender({ template: null, loading: true, onRetry });
		expect(getByText('Đang tải quy trình mẫu…')).toBeTruthy();
		await rerender({ loading: false, error: 'Mất mạng', onRetry });
		expect(getByText('Chưa tải được quy trình mẫu')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();
		await rerender({ error: undefined, template: null, onRetry: undefined });
		expect(getByText('Chưa có quy trình mẫu')).toBeTruthy();
	});

	it('timeline hiển thị mốc ngày sau trồng, AI check không ghi thẳng, toggle việc thường', async () => {
		const onToggleTask = vi.fn();
		const onCheckWithAi = vi.fn();
		const { getByText, getByRole, queryByRole } = render(TemplateTimeline, {
			props: { tasks: taskList, title: 'Lịch mẫu', onToggleTask, onCheckWithAi },
		});
		expect(getByText('Lịch mẫu')).toBeTruthy();
		expect(getByText('Ngày 0 sau trồng')).toBeTruthy();
		expect(getByText('Ngày 10 sau trồng')).toBeTruthy();
		expect(getByText('Ngày 20 sau trồng')).toBeTruthy();
		expect(getByText('Bỏ qua')).toBeTruthy();
		expect(queryByRole('button', { name: 'Đánh dấu đã làm: Bón thúc hữu cơ' })).toBeNull();

		await fireEvent.click(getByRole('button', { name: 'Kiểm tra với AI' }));
		expect(onCheckWithAi).toHaveBeenCalledWith(taskList[2]);
		await fireEvent.click(getByRole('button', { name: 'Đánh dấu đã làm: Tưới lần đầu' }));
		await fireEvent.click(getByRole('button', { name: 'Hoàn tác: Gieo hạt' }));
		expect(onToggleTask).toHaveBeenCalledTimes(2);
	});

	it('timeline có loading, lỗi và rỗng', async () => {
		const onRetry = vi.fn();
		const { getByText, getByRole, rerender } = render(TemplateTimeline, {
			props: { tasks: [], loading: true },
		});
		expect(getByText('Đang tải quy trình mẫu…')).toBeTruthy();
		await rerender({ loading: false, error: 'Mất mạng', onRetry });
		expect(getByText('Chưa tải được lịch mẫu')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();
		await rerender({ error: undefined, tasks: [], onRetry: undefined });
		expect(getByText('Quy trình này chưa có mốc việc nào.')).toBeTruthy();
	});
});

describe('WeeklyHealthSummary', () => {
	it('tóm tắt tuần có nghe đọc theo thao tác người dùng, không tự động đọc', async () => {
		const onReadAloud = vi.fn();
		const { getByText, getByRole, rerender } = render(WeeklyHealthSummary, {
			props: { data: weekly, onReadAloud },
		});
		expect(onReadAloud).not.toHaveBeenCalled();
		expect(getByText('Tuần này · 09–15/12')).toBeTruthy();
		expect(getByText('Đã ghi 9 hoạt động.')).toBeTruthy();
		expect(getByText('82')).toBeTruthy();
		expect(getByText('95%')).toBeTruthy();
		expect(getByText('1 cảnh báo')).toBeTruthy();
		expect(getByText('Tổng hợp từ nhật ký mẫu.')).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Nghe đọc' }));
		expect(onReadAloud).toHaveBeenCalledOnce();
		await rerender({ data: weekly, onReadAloud, readingAloud: true });
		const reading = getByRole('button', { name: /Đang đọc/ });
		expect(reading.hasAttribute('disabled')).toBe(true);
	});

	it('có loading, lỗi/thử lại và rỗng', async () => {
		const onRetry = vi.fn();
		const { getByText, getByRole, rerender } = render(WeeklyHealthSummary, {
			props: { loading: true },
		});
		expect(getByText('Đang tải tóm tắt tuần…')).toBeTruthy();
		await rerender({ loading: false, error: 'Mất mạng', onRetry });
		expect(getByText('Mất mạng')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();
		await rerender({ error: undefined, data: null, onRetry: undefined });
		expect(getByText('Chưa có tóm tắt tuần này')).toBeTruthy();
	});
});
