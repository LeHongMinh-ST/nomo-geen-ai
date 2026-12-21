import { fireEvent, render } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { authState } from '#lib/features/auth';
import { api } from '#lib/kernel/api';

const goto = vi.fn();
vi.mock('$app/navigation', () => ({ goto: (...args: unknown[]) => goto(...args) }));

import PersonalInfoScreen from '../components/personal-info-screen.svelte';

describe('Personal info screen (P3.3)', () => {
	afterEach(() => {
		authState.session = null;
		goto.mockReset();
	});

	it('shows saved goals/sensitive groups from the session and sends edit CTA to /ai', async () => {
		authState.session = {
			account: {
				accountId: 'acc-1',
				loginIdentifier: '0912345678',
				role: 'FARMER',
				status: 'ACTIVE',
			},
			household: {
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
			},
		};
		vi.spyOn(api, 'getHousehold').mockRejectedValue(new Error('offline'));

		const { getByText, getByRole } = render(PersonalInfoScreen);
		expect(getByText('Ba Đình, Hà Nội')).toBeTruthy();
		expect(getByText('Bán ra thị trường')).toBeTruthy();
		expect(getByText('Trẻ nhỏ')).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: /Nói để sửa thông tin/ }));
		expect(goto).toHaveBeenCalledWith(
			`/voice?q=${encodeURIComponent('Tôi muốn sửa thông tin cá nhân')}`,
		);
	});
});
