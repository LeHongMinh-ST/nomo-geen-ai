import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { authState } from '#lib/features/auth';
import { ApiError, api, type HouseholdProfile, type HouseholdRecord } from '#lib/kernel/api';

const goto = vi.fn();
vi.mock('$app/navigation', () => ({ goto: (...args: unknown[]) => goto(...args) }));

import PersonalInfoScreen from '../components/personal-info-screen.svelte';

function baseHousehold(overrides: Partial<HouseholdProfile> = {}): HouseholdProfile {
	return {
		householdId: 'hh-1',
		displayName: 'Nguyễn Thị Lan',
		provinceCode: '01',
		communeCode: '00004',
		textScale: 'normal',
		voiceEnabled: true,
		notifyWeather: true,
		notifyDiagnosis: true,
		notifyCapture: true,
		reminderEnabled: true,
		quietHoursStart: null,
		quietHoursEnd: null,
		goals: ['market_sale'],
		sensitiveGroups: ['children'],
		...overrides,
	};
}

function rawHousehold(profile: HouseholdProfile): HouseholdRecord {
	return {
		id: profile.householdId,
		ownerAccountId: 'acc-1',
		displayName: profile.displayName,
		provinceCode: profile.provinceCode,
		communeCode: profile.communeCode,
		textScale: profile.textScale,
		voiceEnabled: profile.voiceEnabled,
		notifyWeather: profile.notifyWeather,
		notifyDiagnosis: profile.notifyDiagnosis,
		notifyCapture: profile.notifyCapture,
		reminderEnabled: profile.reminderEnabled,
		quietHoursStart: profile.quietHoursStart,
		quietHoursEnd: profile.quietHoursEnd,
		goals: profile.goals,
		sensitiveGroups: profile.sensitiveGroups,
		status: 'ACTIVE',
		createdAt: '2026-12-21T00:00:00.000Z',
		updatedAt: '2026-12-21T00:00:00.000Z',
	};
}

function signIn(household: HouseholdProfile = baseHousehold()): HouseholdProfile {
	authState.session = {
		account: {
			accountId: 'acc-1',
			loginIdentifier: '0912345678',
			role: 'FARMER',
			status: 'ACTIVE',
		},
		household,
	};
	return household;
}

function mockServerHousehold(initial: HouseholdProfile) {
	let server = initial;
	vi.spyOn(api, 'getHousehold').mockImplementation(async () => ({
		household: rawHousehold(server),
		consents: [],
	}));
	const update = vi.spyOn(api, 'updateHousehold').mockImplementation(async (patch) => {
		server = { ...server, ...patch };
		return server;
	});
	return { update, current: () => server };
}

describe('Personal info screen (P3.3)', () => {
	afterEach(() => {
		authState.session = null;
		goto.mockReset();
		vi.restoreAllMocks();
	});

	it('shows saved goals/sensitive groups from the session and sends edit CTA to /ai', async () => {
		signIn();
		vi.spyOn(api, 'getHousehold').mockRejectedValue(new Error('offline'));

		const { getByText, getByRole } = render(PersonalInfoScreen);
		expect(getByText('Ba Đình, Hà Nội')).toBeTruthy();
		expect(getByText('Bán ra thị trường')).toBeTruthy();
		expect(getByText('Trẻ nhỏ')).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: /Nói để sửa thông tin/ }));
		expect(goto).toHaveBeenCalledWith(
			`/ai?q=${encodeURIComponent('Tôi muốn sửa thông tin cá nhân')}`,
		);
	});

	it('edits display name manually, sends PATCH /households/me, refreshes rows and shows toast', async () => {
		const initial = signIn();
		const server = mockServerHousehold(initial);
		const { getByRole, getByLabelText, findByText, queryByText } = render(PersonalInfoScreen);

		await fireEvent.click(getByRole('button', { name: 'Sửa thủ công' }));
		const input = getByLabelText('Họ và tên') as HTMLInputElement;
		await waitFor(() => expect(document.activeElement).toBe(input));
		expect(input.value).toBe('Nguyễn Thị Lan');

		await fireEvent.input(input, { target: { value: 'Nguyễn Văn A' } });
		await fireEvent.click(getByRole('button', { name: 'Lưu thông tin' }));

		await waitFor(() =>
			expect(server.update).toHaveBeenCalledWith({ displayName: 'Nguyễn Văn A' }),
		);
		expect(server.current().displayName).toBe('Nguyễn Văn A');
		expect(await findByText('Đã cập nhật thông tin cá nhân.')).toBeTruthy();
		expect(await findByText('Nguyễn Văn A')).toBeTruthy();
		expect(getByRole('button', { name: 'Sửa thủ công' })).toBeTruthy();
		expect(queryByText('Đóng form sửa')).toBeNull();
	});

	it('edits location, goals and sensitive groups with shared enum lists', async () => {
		const initial = signIn(baseHousehold({ goals: [], sensitiveGroups: [] }));
		const server = mockServerHousehold(initial);
		const { getByRole, findByText } = render(PersonalInfoScreen);

		await fireEvent.click(getByRole('button', { name: 'Sửa thủ công' }));
		await fireEvent.click(getByRole('button', { name: /Tỉnh\/Thành phố/ }));
		await fireEvent.click(getByRole('option', { name: 'Hồ Chí Minh' }));
		await fireEvent.click(getByRole('button', { name: /Xã\/Phường/ }));
		await fireEvent.click(getByRole('option', { name: 'Bến Thành' }));
		await fireEvent.click(getByRole('button', { name: 'Sản xuất an toàn' }));
		await fireEvent.click(getByRole('checkbox', { name: 'Phụ nữ mang thai' }));
		await fireEvent.click(getByRole('button', { name: 'Lưu thông tin' }));

		await waitFor(() =>
			expect(server.update).toHaveBeenCalledWith({
				provinceCode: '79',
				communeCode: '26743',
				goals: ['safe_produce'],
				sensitiveGroups: ['pregnant'],
			}),
		);
		expect(await findByText('Bến Thành, Hồ Chí Minh')).toBeTruthy();
		expect(await findByText('Sản xuất an toàn')).toBeTruthy();
		expect(await findByText('Phụ nữ mang thai')).toBeTruthy();
	});

	it('blocks invalid display name, marks aria-invalid and focuses the field', async () => {
		signIn();
		vi.spyOn(api, 'getHousehold').mockRejectedValue(new Error('offline'));
		const update = vi.spyOn(api, 'updateHousehold');
		const { getByRole, getByLabelText, getByText } = render(PersonalInfoScreen);

		await fireEvent.click(getByRole('button', { name: 'Sửa thủ công' }));
		const input = getByLabelText('Họ và tên') as HTMLInputElement;
		await fireEvent.input(input, { target: { value: '   ' } });
		await fireEvent.click(getByRole('button', { name: 'Lưu thông tin' }));

		expect(getByText('Vui lòng nhập họ và tên.')).toBeTruthy();
		expect(input.getAttribute('aria-invalid')).toBe('true');
		expect(input.getAttribute('aria-describedby')).toBe('personal-info-name-error');
		expect(document.activeElement).toBe(input);
		expect(update).not.toHaveBeenCalled();
	});

	it.each([
		['INVALID_HOUSEHOLD_GOAL', 'Mục tiêu sản xuất không hợp lệ.'],
		['INVALID_SENSITIVE_GROUP', 'Nhóm cần chú ý không hợp lệ.'],
	])('maps server error %s to Vietnamese copy', async (code, message) => {
		signIn();
		vi.spyOn(api, 'getHousehold').mockRejectedValue(new Error('offline'));
		const update = vi
			.spyOn(api, 'updateHousehold')
			.mockRejectedValue(new ApiError(code, 'raw server message', 400));
		const { getByRole, getByLabelText, findByText } = render(PersonalInfoScreen);

		await fireEvent.click(getByRole('button', { name: 'Sửa thủ công' }));
		await fireEvent.input(getByLabelText('Họ và tên'), { target: { value: 'Nguyễn Văn A' } });
		await fireEvent.click(getByRole('button', { name: 'Lưu thông tin' }));

		expect(await findByText(message)).toBeTruthy();
		expect(await findByText('Chưa lưu được thông tin')).toBeTruthy();
		expect(update).toHaveBeenCalledOnce();
	});
});
