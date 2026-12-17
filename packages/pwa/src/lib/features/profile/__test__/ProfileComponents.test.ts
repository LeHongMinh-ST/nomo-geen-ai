import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import HouseholdMemberList from '../components/HouseholdMemberList.svelte';
import MemberForm from '../components/MemberForm.svelte';
import NotificationSettings from '../components/NotificationSettings.svelte';
import PrivacyDataSection from '../components/PrivacyDataSection.svelte';
import ProfileHeader from '../components/ProfileHeader.svelte';
import TextScaleSetting from '../components/TextScaleSetting.svelte';
import type { HouseholdMember, NotificationPreferences } from '../types';

const owner: HouseholdMember = {
	id: 'm1',
	name: 'Nguyễn Thị Lan',
	relation: 'Chủ hộ',
	role: 'owner',
	birthYear: '1968',
	sensitiveGroups: ['elderly'],
	phoneMasked: '0912 *** 678',
};
const member: HouseholdMember = {
	id: 'm2',
	name: 'Bé Na',
	relation: 'Con',
	role: 'member',
	birthYear: '2024',
	sensitiveGroups: ['children'],
};

const prefs: NotificationPreferences = {
	enabled: true,
	weather: true,
	schedule: true,
	safety: true,
	community: false,
	aiResults: true,
};

describe('ProfileHeader', () => {
	it('hiển thị tên, vai trò, vị trí, SĐT che và gọi onEdit', async () => {
		const onEdit = vi.fn();
		const { getByRole, getByText } = render(ProfileHeader, {
			props: {
				name: 'Nguyễn Thị Lan',
				locationLabel: 'Uy Nỗ, Hà Nội',
				phoneMasked: '0912 *** 678',
				onEdit,
			},
		});
		expect(getByRole('heading', { name: 'Nguyễn Thị Lan' })).toBeTruthy();
		expect(getByText('Chủ hộ')).toBeTruthy();
		expect(getByText('Uy Nỗ, Hà Nội')).toBeTruthy();
		expect(getByText('0912 *** 678')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Sửa thông tin' }));
		expect(onEdit).toHaveBeenCalledOnce();
	});

	it('có trạng thái loading', () => {
		const { getByLabelText } = render(ProfileHeader, {
			props: { name: 'Nguyễn Thị Lan', loading: true },
		});
		expect(getByLabelText('Đang tải hồ sơ')).toBeTruthy();
	});
});

describe('HouseholdMemberList', () => {
	it('hiển thị thành viên, nhóm chú ý, sửa và xác nhận xóa', async () => {
		const onEdit = vi.fn();
		const onRemove = vi.fn();
		const { getByText, getByRole, queryByRole } = render(HouseholdMemberList, {
			props: {
				members: [owner, member],
				sensitiveLabels: { children: 'Trẻ nhỏ', elderly: 'Người cao tuổi' },
				onEdit,
				onRemove,
			},
		});
		expect(getByText('Nguyễn Thị Lan')).toBeTruthy();
		expect(getByText('Bé Na')).toBeTruthy();
		expect(getByText('Cần chú ý: Trẻ nhỏ')).toBeTruthy();
		expect(queryByRole('button', { name: 'Xóa Nguyễn Thị Lan' })).toBeNull();

		await fireEvent.click(getByRole('button', { name: 'Sửa Bé Na' }));
		expect(onEdit).toHaveBeenCalledWith(member);

		await fireEvent.click(getByRole('button', { name: 'Xóa Bé Na' }));
		expect(getByText('Xóa thành viên?')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Xóa thành viên' }));
		expect(onRemove).toHaveBeenCalledWith(member);
	});

	it('có trạng thái loading, lỗi, rỗng và thêm', async () => {
		const onAdd = vi.fn();
		const onRetry = vi.fn();
		const { getByText, getByRole, getAllByRole, rerender } = render(HouseholdMemberList, {
			props: { loading: true, onAdd },
		});
		expect(getByText('Đang tải thành viên…')).toBeTruthy();
		await rerender({ loading: false, error: 'Mất mạng', onRetry });
		expect(getByText('Mất mạng')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();
		await rerender({ error: undefined, members: [] });
		expect(getByText('Chưa có thành viên nào')).toBeTruthy();
		await fireEvent.click(getAllByRole('button', { name: 'Thêm thành viên' })[0]);
		expect(onAdd).toHaveBeenCalledOnce();
	});
});

describe('MemberForm', () => {
	it('validate và phát form thêm thành viên', async () => {
		const onsubmit = vi.fn();
		const { getByRole, getByText, getByLabelText } = render(MemberForm, {
			props: { open: true, onsubmit },
		});
		await fireEvent.click(getByRole('button', { name: 'Lưu thành viên' }));
		expect(getByText('Vui lòng nhập họ và tên.')).toBeTruthy();
		expect(getByText('Vui lòng chọn quan hệ.')).toBeTruthy();
		expect(onsubmit).not.toHaveBeenCalled();

		await fireEvent.input(getByLabelText(/Họ và tên/), { target: { value: 'Chú Hùng' } });
		await fireEvent.click(getByRole('button', { name: /Quan hệ với chủ hộ/ }));
		await fireEvent.click(getByRole('option', { name: 'Anh/Chị/Em' }));
		await fireEvent.input(getByLabelText('Năm sinh (không bắt buộc)'), {
			target: { value: '75' },
		});
		await fireEvent.click(getByRole('button', { name: 'Lưu thành viên' }));
		expect(getByText('Năm sinh phải gồm 4 chữ số.')).toBeTruthy();
		expect(onsubmit).not.toHaveBeenCalled();

		await fireEvent.input(getByLabelText('Năm sinh (không bắt buộc)'), {
			target: { value: '1975' },
		});
		await fireEvent.click(getByRole('checkbox', { name: 'Người cao tuổi' }));
		await fireEvent.click(getByRole('button', { name: 'Lưu thành viên' }));
		expect(onsubmit).toHaveBeenCalledWith({
			name: 'Chú Hùng',
			relation: 'sibling',
			role: 'member',
			birthYear: '1975',
			sensitiveGroups: ['elderly'],
		});
	});

	it('sửa thành viên có nút xóa trừ chủ hộ', async () => {
		const onDelete = vi.fn();
		const oncancel = vi.fn();
		const { getByRole, getByLabelText, queryByRole } = render(MemberForm, {
			props: { open: true, member: owner, onDelete, oncancel },
		});
		expect((getByLabelText(/Họ và tên/) as HTMLInputElement).value).toBe('Nguyễn Thị Lan');
		expect(queryByRole('button', { name: 'Xóa thành viên' })).toBeNull();
		await fireEvent.click(getByRole('button', { name: 'Hủy' }));
		expect(oncancel).toHaveBeenCalledOnce();

		const memberRender = render(MemberForm, {
			props: { open: true, member, onDelete },
		});
		await fireEvent.click(memberRender.getByRole('button', { name: 'Xóa thành viên' }));
		expect(onDelete).toHaveBeenCalledWith(member);
	});
});

describe('NotificationSettings', () => {
	it('phát thay đổi, tắt phần con khi tắt tổng và khóa cảnh báo an toàn', async () => {
		const onchange = vi.fn();
		const { getByRole, getByText, rerender } = render(NotificationSettings, {
			props: { value: prefs, onchange },
		});
		await fireEvent.click(getByRole('switch', { name: /Cảnh báo thời tiết/ }));
		expect(onchange).toHaveBeenLastCalledWith({ ...prefs, weather: false });

		const safety = getByRole('switch', { name: /Cảnh báo an toàn/ });
		expect(safety.hasAttribute('disabled')).toBe(true);
		expect(safety.getAttribute('aria-checked')).toBe('true');

		await rerender({ value: { ...prefs, enabled: false } });
		expect(getByText(/Thông báo đang tắt/)).toBeTruthy();
		expect(getByRole('switch', { name: /Nhắc lịch chăm sóc/ }).hasAttribute('disabled')).toBe(true);
	});
});

describe('TextScaleSetting', () => {
	it('bật chữ lớn, cập nhật xem trước và phát onchange', async () => {
		const onchange = vi.fn();
		const { getByRole, getByText } = render(TextScaleSetting, {
			props: { onchange },
		});
		const preview = getByText('Cải ngọt luống 6 an toàn thu hoạch từ 22/12 lúc 07:30.');
		expect(preview.style.fontSize).toBe('15px');
		await fireEvent.click(getByRole('switch', { name: /Dùng chữ lớn/ }));
		expect(onchange).toHaveBeenCalledWith(true);
		expect(preview.style.fontSize).toBe('17.25px');
	});
});

describe('PrivacyDataSection', () => {
	it('xuất dữ liệu và xác nhận xóa vĩnh viễn', async () => {
		const onExport = vi.fn();
		const onDeleteRequest = vi.fn();
		const { getByRole, getByText } = render(PrivacyDataSection, {
			props: { onExport, onDeleteRequest },
		});
		expect(getByText(/chỉ lưu Tỉnh\/Xã/)).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: /Xuất dữ liệu/ }));
		expect(onExport).toHaveBeenCalledOnce();
		await fireEvent.click(getByRole('button', { name: /^Xóa dữ liệu$/ }));
		expect(getByText('Xóa toàn bộ dữ liệu?')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Xóa vĩnh viễn' }));
		expect(onDeleteRequest).toHaveBeenCalledOnce();
	});

	it('hiển thị loading, lỗi và thông báo', async () => {
		const { getByText, getByRole } = render(PrivacyDataSection, {
			props: {
				exporting: true,
				error: 'Lỗi xuất',
				message: 'Đã gửi yêu cầu',
			},
		});
		expect(getByText('Lỗi xuất')).toBeTruthy();
		expect(getByText('Đã gửi yêu cầu')).toBeTruthy();
		expect(getByRole('button', { name: /Đang chuẩn bị dữ liệu/ }).hasAttribute('disabled')).toBe(
			true,
		);
	});
});
