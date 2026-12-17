import { fireEvent, render, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import DisclaimerNote from '../components/DisclaimerNote.svelte';
import ExtensionContactCard from '../components/ExtensionContactCard.svelte';
import RedAlertBanner from '../components/RedAlertBanner.svelte';
import RedAlertSheet from '../components/RedAlertSheet.svelte';
import StructuredSymptomQuestionnaire from '../components/StructuredSymptomQuestionnaire.svelte';
import type { ExtensionContact, SymptomAnswers } from '../types';

const contact: ExtensionContact = {
	name: 'Bác sĩ Nguyễn Văn An',
	role: 'Thú y xã',
	area: 'Xã Uy Nỗ, Đông Anh',
	phone: '0901234567',
	hours: '7:30–17:00',
	support: 'Khám đàn, tư vấn phòng dịch',
};

describe('RedAlertBanner', () => {
	it('hiển thị cảnh báo đỏ trước phân tích ảnh và CTA xử lý', async () => {
		const onOpen = vi.fn();
		const { getByRole, getByText } = render(RedAlertBanner, { props: { onOpen } });
		expect(getByRole('alert')).toBeTruthy();
		expect(getByText('Cảnh báo đỏ — nghi bệnh nguy hiểm')).toBeTruthy();
		expect(getByText(/Không đợi phân tích ảnh/)).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Xem hướng dẫn xử lý' }));
		expect(onOpen).toHaveBeenCalledOnce();
	});

	it('ẩn nút khi không có callback', () => {
		const { queryByRole } = render(RedAlertBanner, { props: {} });
		expect(queryByRole('button')).toBeNull();
	});
});

describe('RedAlertSheet', () => {
	it('hiển thị đủ bước cách ly/không bán/giết mổ/xử lý xác/gọi thú y, không có phác đồ điều trị', async () => {
		const onLogEvent = vi.fn();
		const onClose = vi.fn();
		const onCall = vi.fn();
		const { getByText, getByRole, queryByText } = render(RedAlertSheet, {
			props: {
				open: true,
				herdName: 'Gà thịt 30 con',
				reason: '8 con chết trong 24 giờ',
				signs: ['Bỏ ăn', 'Thở gấp'],
				contact,
				onCall,
				onLogEvent,
				onClose,
			},
		});

		expect(getByRole('heading', { name: 'Cảnh báo đỏ nghi dịch bệnh' })).toBeTruthy();
		expect(getByText('Gà thịt 30 con')).toBeTruthy();
		expect(getByText('8 con chết trong 24 giờ')).toBeTruthy();
		expect(getByText(/Cách ly con bệnh/)).toBeTruthy();
		expect(getByText(/Không bán, không giết mổ/)).toBeTruthy();
		expect(getByText(/chôn với vôi bột/)).toBeTruthy();
		expect(getByText(/Gọi thú y xã\/tỉnh ngay/)).toBeTruthy();
		expect(queryByText(/phác đồ/i)).toBeNull();
		expect(queryByText(/kháng sinh/i)).toBeNull();
		expect(getByRole('link', { name: /Gọi 0901234567/ }).getAttribute('href')).toBe(
			'tel:0901234567',
		);
		await fireEvent.click(getByRole('button', { name: 'Ghi vào sổ đàn' }));
		expect(onLogEvent).toHaveBeenCalledOnce();
		await fireEvent.click(getByRole('button', { name: 'Đã hiểu' }));
		expect(onClose).toHaveBeenCalledOnce();
	});
});

describe('ExtensionContactCard', () => {
	it('hiển thị liên hệ thú y và link gọi điện', async () => {
		const onCall = vi.fn();
		const { getByText, getByRole } = render(ExtensionContactCard, {
			props: { contact, onCall },
		});
		expect(getByText('Bác sĩ Nguyễn Văn An')).toBeTruthy();
		expect(getByText(/Thú y xã · Xã Uy Nỗ/)).toBeTruthy();
		expect(getByText('Giờ làm việc: 7:30–17:00')).toBeTruthy();
		const link = getByRole('link', { name: /Gọi 0901234567/ });
		expect(link.getAttribute('href')).toBe('tel:0901234567');
		await fireEvent.click(link);
		expect(onCall).toHaveBeenCalledWith('0901234567');
	});

	it('có trạng thái rỗng, loading, lỗi và disabled', async () => {
		const onRetry = vi.fn();
		const { getByText, getByRole, queryByRole, rerender } = render(ExtensionContactCard, {
			props: { loading: true },
		});
		expect(getByText('Đang tải liên hệ thú y…')).toBeTruthy();

		await rerender({ loading: false, error: 'Lỗi mạng', onRetry });
		expect(getByText('Lỗi mạng')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();

		await rerender({ error: undefined, contact: null });
		expect(getByText('Chưa có thông tin liên hệ cho khu vực này.')).toBeTruthy();
		expect(queryByRole('link')).toBeNull();

		await rerender({ contact, disabled: true });
		expect(getByRole('button', { name: 'Gọi 0901234567' }).hasAttribute('disabled')).toBe(true);
	});
});

describe('DisclaimerNote', () => {
	it('hiển thị miễn trừ mặc định hoặc nội dung truyền vào', async () => {
		const { getByRole, rerender } = render(DisclaimerNote, { props: {} });
		expect(getByRole('note').textContent).toContain('không thay thế');
		await rerender({ text: 'Miễn trừ tùy chỉnh' });
		expect(getByRole('note').textContent).toContain('Miễn trừ tùy chỉnh');
	});
});

describe('StructuredSymptomQuestionnaire', () => {
	it('bắt buộc trả lời câu hỏi rồi gửi đủ câu trả lời có cấu trúc', async () => {
		const onSubmit = vi.fn();
		const onChange = vi.fn();
		const { getByRole, getAllByRole, getAllByText } = render(StructuredSymptomQuestionnaire, {
			props: { onsubmit: onSubmit, onchange: onChange },
		});

		await fireEvent.click(getByRole('button', { name: 'Kiểm tra triệu chứng' }));
		expect(getAllByText('Vui lòng trả lời câu này')).toHaveLength(8);
		expect(getAllByRole('alert')).toHaveLength(8);
		expect(onSubmit).not.toHaveBeenCalled();

		const sickInput = getByRole('spinbutton', { name: 'Số con đang có dấu hiệu bệnh' });
		const deathInput = getByRole('spinbutton', { name: 'Số con chết trong 24 giờ qua' });
		await fireEvent.input(sickInput, { target: { value: '8' } });
		await fireEvent.input(deathInput, { target: { value: '5' } });

		await fireEvent.click(
			within(getByRole('group', { name: 'Ăn uống của đàn' })).getByRole('button', {
				name: 'Bỏ ăn',
			}),
		);
		await fireEvent.click(
			within(getByRole('group', { name: 'Hô hấp' })).getByRole('button', {
				name: 'Thở gấp / ngáp',
			}),
		);
		await fireEvent.click(
			within(getByRole('group', { name: 'Phân' })).getByRole('button', { name: 'Trắng / xanh' }),
		);
		await fireEvent.click(
			within(getByRole('group', { name: 'Mào / da' })).getByRole('button', { name: 'Xuất huyết' }),
		);
		await fireEvent.click(
			within(getByRole('group', { name: 'Ngày tuổi' })).getByRole('button', { name: '3–8 tuần' }),
		);
		await fireEvent.click(
			within(getByRole('group', { name: 'Vắc-xin đã tiêm' })).getByRole('button', {
				name: 'Chưa tiêm',
			}),
		);

		await fireEvent.click(getByRole('button', { name: 'Kiểm tra triệu chứng' }));
		expect(onSubmit).toHaveBeenCalledOnce();
		const answers = onSubmit.mock.calls[0][0] as SymptomAnswers;
		expect(answers).toMatchObject({
			sickCount: 8,
			deaths24h: 5,
			appetite: 'stopped',
			breathing: 'gasping',
			droppings: 'white_green',
			combSkin: 'bleeding',
			ageGroup: '3_8w',
			vaccinated: 'no',
		});
		expect(onChange).toHaveBeenCalled();
	});

	it('offline khóa gửi và loading/error hiển thị rõ', async () => {
		const onSubmit = vi.fn();
		const { getByText, getByRole, rerender } = render(StructuredSymptomQuestionnaire, {
			props: { offline: true, onsubmit: onSubmit },
		});
		expect(getByText('Chưa có mạng — chưa thể kiểm tra dấu hiệu dịch.')).toBeTruthy();
		expect(getByRole('button', { name: 'Kiểm tra triệu chứng' }).hasAttribute('disabled')).toBe(
			true,
		);

		await rerender({ loading: true });
		expect(getByText('Đang tải bộ câu hỏi…')).toBeTruthy();

		await rerender({ loading: false, error: 'Mất kết nối' });
		expect(getByText('Chưa kiểm tra được triệu chứng')).toBeTruthy();
		expect(getByText('Mất kết nối')).toBeTruthy();
	});
});
