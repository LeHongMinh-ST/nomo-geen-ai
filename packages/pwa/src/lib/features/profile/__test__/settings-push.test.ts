import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authState } from '#lib/features/auth';
import { api } from '#lib/kernel/api';
import { apiErrorFromBody } from '#lib/kernel/api/errors';
import SettingsScreen from '../components/settings-screen.svelte';

const VAPID_PUBLIC_KEY =
	'BIp_IJhX4dvG4JiFU8fGuofNTtRu0qyvDLIg2bSfnbBBQ7nupIPubF_peI72p9tpk9Fdw8AQteGtarcLVMpQAF4';

function signIn() {
	authState.session = {
		account: {
			accountId: 'acc-push',
			loginIdentifier: 'push@test.local',
			role: 'FARMER',
			status: 'ACTIVE',
		},
		household: {
			householdId: 'hh-push',
			displayName: 'Hộ Push',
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
			goals: [],
			sensitiveGroups: [],
		},
	};
}

describe('Profile settings Web Push', () => {
	const originalNavigator = globalThis.navigator;

	beforeEach(() => {
		signIn();
		vi.stubGlobal('Notification', {
			permission: 'default',
			requestPermission: vi.fn().mockResolvedValue('granted'),
		});
		vi.stubGlobal('PushManager', function PushManager() {});
		const registration = {
			active: true,
			pushManager: {
				getSubscription: vi.fn().mockResolvedValue(null),
				subscribe: vi.fn().mockResolvedValue({
					endpoint: 'https://push.example/settings-sub',
					toJSON: () => ({
						endpoint: 'https://push.example/settings-sub',
						keys: { p256dh: 'p256dh-settings', auth: 'auth-settings' },
					}),
					getKey: () => null,
				}),
			},
		};
		Object.defineProperty(globalThis, 'navigator', {
			configurable: true,
			value: {
				userAgent: 'Android Chrome',
				serviceWorker: {
					getRegistration: vi.fn().mockResolvedValue(registration),
					ready: Promise.resolve(registration),
				},
			},
		});
		vi.spyOn(api, 'getPushConfig').mockResolvedValue({
			enabled: true,
			publicKey: VAPID_PUBLIC_KEY,
		});
		vi.spyOn(api, 'subscribePush').mockResolvedValue({ subscribed: true });
	});

	afterEach(() => {
		authState.session = null;
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		Object.defineProperty(globalThis, 'navigator', {
			value: originalNavigator,
			configurable: true,
		});
	});

	it('asks permission from the settings card and registers the device subscription', async () => {
		const { getByRole, findByText } = render(SettingsScreen);

		await fireEvent.click(getByRole('button', { name: 'Bật thông báo' }));

		await waitFor(() =>
			expect(api.subscribePush).toHaveBeenCalledWith({
				endpoint: 'https://push.example/settings-sub',
				keys: { p256dh: 'p256dh-settings', auth: 'auth-settings' },
				userAgent: 'Android Chrome',
			}),
		);
		expect(await findByText('Thông báo đã được bật')).toBeTruthy();
	});

	it('stays off and offers the button again when the server cannot save the device', async () => {
		vi.mocked(api.subscribePush).mockRejectedValueOnce(
			apiErrorFromBody({ message: 'Internal server error' }, 500),
		);
		vi.mocked(Notification.requestPermission).mockImplementation(async () => {
			vi.stubGlobal('Notification', { permission: 'granted' });
			return 'granted';
		});
		const { getByRole, findByText, queryByText } = render(SettingsScreen);

		await fireEvent.click(getByRole('button', { name: 'Bật thông báo' }));
		expect(await findByText('Máy chủ đang gặp sự cố. Vui lòng thử lại sau.')).toBeTruthy();
		expect(queryByText('Thông báo đã được bật')).toBeNull();

		await fireEvent.click(getByRole('button', { name: 'Bật thông báo' }));
		expect(await findByText('Thông báo đã được bật')).toBeTruthy();
	});

	it('does not claim to be on when reopened with a device the server does not know', async () => {
		vi.stubGlobal('Notification', { permission: 'granted' });
		vi.stubGlobal('navigator', { ...globalThis.navigator, onLine: true });
		vi.mocked(api.subscribePush).mockRejectedValue(new Error('down'));
		const { findByRole, queryByText } = render(SettingsScreen);

		expect(await findByRole('button', { name: 'Bật thông báo' })).toBeTruthy();
		expect(queryByText('Thông báo đã được bật')).toBeNull();
	});
});
