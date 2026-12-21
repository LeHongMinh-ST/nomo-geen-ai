import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { authState } from '#lib/features/auth';
import { api, type HouseholdProfile } from '#lib/kernel/api';
import SettingsScreen from '../components/settings-screen.svelte';

function household(overrides: Partial<HouseholdProfile> = {}): HouseholdProfile {
	return {
		householdId: 'hh-settings',
		displayName: 'Hộ Cài Đặt',
		provinceCode: '01',
		communeCode: '00001',
		textScale: 'normal',
		voiceEnabled: true,
		notifyWeather: true,
		notifyDiagnosis: true,
		notifyCapture: true,
		reminderEnabled: true,
		quietHoursStart: '22:00',
		quietHoursEnd: '06:00',
		goals: [],
		sensitiveGroups: [],
		...overrides,
	};
}

function signIn(profile: HouseholdProfile = household()) {
	authState.session = {
		account: {
			accountId: 'acc-settings',
			loginIdentifier: 'settings@test.local',
			role: 'FARMER',
			status: 'ACTIVE',
		},
		household: profile,
	};
}

function switchByName(container: Element | Document, pattern: RegExp): HTMLElement {
	const matches = Array.from(container.querySelectorAll('[role="switch"]')).filter((element) =>
		pattern.test(element.getAttribute('aria-label') ?? element.textContent ?? ''),
	);
	const found = matches[0];
	if (!found) throw new Error(`switch not found: ${pattern}`);
	return found as HTMLElement;
}

describe('Profile settings screen', () => {
	afterEach(() => {
		authState.session = null;
		vi.restoreAllMocks();
	});

	it('saves text scale with reminder and quiet-hours preferences', async () => {
		signIn();
		const update = vi
			.spyOn(api, 'updatePreferences')
			.mockImplementation(async (patch) => household({ ...patch }));
		const { container, getByRole } = render(SettingsScreen);

		const largeText = getByRole('switch', { name: /Chữ to/ });
		await fireEvent.click(largeText);

		await waitFor(() => expect(update).toHaveBeenCalledOnce());
		expect(update).toHaveBeenCalledWith({
			textScale: 'large',
			voiceEnabled: true,
			notifyWeather: true,
			notifyDiagnosis: true,
			notifyCapture: true,
			reminderEnabled: true,
			quietHoursStart: '22:00',
			quietHoursEnd: '06:00',
		});
		expect(switchByName(container, /Chữ to/).getAttribute('aria-checked')).toBe('true');
	});

	it('toggles voiceEnabled/readAnswers and rolls back on failure', async () => {
		signIn();
		const update = vi
			.spyOn(api, 'updatePreferences')
			.mockImplementation(async (patch) => household({ ...patch }));
		const { getByRole, findByText } = render(SettingsScreen);
		const voice = getByRole('switch', { name: /Đọc to câu trả lời/ });
		await fireEvent.click(voice);

		await waitFor(() => expect(update).toHaveBeenCalledOnce());
		expect(update).toHaveBeenCalledWith(expect.objectContaining({ voiceEnabled: false }));
		expect(voice.getAttribute('aria-checked')).toBe('false');

		update.mockRejectedValueOnce(new Error('Không lưu được giọng đọc'));
		await fireEvent.click(voice);
		expect(await findByText('Không lưu được giọng đọc')).toBeTruthy();
		await waitFor(() => expect(voice.getAttribute('aria-checked')).toBe('false'));
	});

	it('master notification switch disables reminder and all notify flags', async () => {
		signIn();
		const update = vi.spyOn(api, 'updatePreferences').mockImplementation(async (patch) => ({
			...household(),
			notifyWeather: patch.notifyWeather ?? true,
			notifyDiagnosis: patch.notifyDiagnosis ?? true,
			notifyCapture: patch.notifyCapture ?? true,
			reminderEnabled: patch.reminderEnabled ?? true,
			textScale: patch.textScale ?? 'normal',
			voiceEnabled: patch.voiceEnabled ?? true,
			quietHoursStart: patch.quietHoursStart ?? null,
			quietHoursEnd: patch.quietHoursEnd ?? null,
		}));
		const { getByRole } = render(SettingsScreen);
		const master = getByRole('switch', { name: /^Thông báo/ });
		await fireEvent.click(master);

		await waitFor(() => expect(update).toHaveBeenCalledOnce());
		expect(update).toHaveBeenCalledWith(
			expect.objectContaining({
				notifyWeather: false,
				notifyDiagnosis: false,
				notifyCapture: false,
				reminderEnabled: false,
			}),
		);
	});

	it('blocks PATCH when quiet hours are equal and shows validation error', async () => {
		signIn();
		const update = vi.spyOn(api, 'updatePreferences').mockResolvedValue(household());
		const { getByRole, findByText } = render(SettingsScreen);

		await fireEvent.click(getByRole('button', { name: /^Kết thúc/ }));
		await fireEvent.click(getByRole('option', { name: '22:00' }));

		expect(await findByText('Giờ bắt đầu và kết thúc không được trùng nhau.')).toBeTruthy();
		expect(update).not.toHaveBeenCalled();
	});

	it('rolls back the switch and shows error when PATCH fails', async () => {
		signIn();
		const update = vi.spyOn(api, 'updatePreferences').mockRejectedValue(new Error('Lỗi máy chủ'));
		const { getByRole, findByText } = render(SettingsScreen);

		const largeText = getByRole('switch', { name: /Chữ to/ });
		await fireEvent.click(largeText);

		await waitFor(() => expect(update).toHaveBeenCalledOnce());
		expect(await findByText('Lỗi máy chủ')).toBeTruthy();
		expect(largeText.getAttribute('aria-checked')).toBe('false');
	});
});
