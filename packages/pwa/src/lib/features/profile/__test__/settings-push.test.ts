import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authState } from '#lib/features/auth';
import { api } from '#lib/kernel/api';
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
});
