import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	currentPushPermissionState,
	detachPushSubscriptionFromServer,
	enablePushNotifications,
	urlBase64ToUint8Array,
} from '../push';

const apiMock = vi.hoisted(() => ({
	getPushConfig: vi.fn(),
	subscribePush: vi.fn(),
	unsubscribePush: vi.fn(),
}));

vi.mock('#lib/kernel/api', () => ({ api: apiMock }));

const VAPID_PUBLIC_KEY =
	'BIp_IJhX4dvG4JiFU8fGuofNTtRu0qyvDLIg2bSfnbBBQ7nupIPubF_peI72p9tpk9Fdw8AQteGtarcLVMpQAF4';

function fakeSubscription(endpoint = 'https://push.example/sub-1') {
	return {
		endpoint,
		toJSON: () => ({
			endpoint,
			keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
		}),
		getKey: () => null,
		unsubscribe: vi.fn(),
	};
}

describe('PWA Web Push helpers', () => {
	const navigation = globalThis.navigator;

	beforeEach(() => {
		vi.clearAllMocks();
		apiMock.getPushConfig.mockResolvedValue({
			enabled: true,
			publicKey: VAPID_PUBLIC_KEY,
		});
		apiMock.subscribePush.mockResolvedValue({ subscribed: true });
		apiMock.unsubscribePush.mockResolvedValue({ unsubscribed: true });
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		Object.defineProperty(globalThis, 'navigator', {
			value: navigation,
			configurable: true,
		});
	});

	it('decodes URL-safe VAPID keys to bytes', () => {
		const bytes = urlBase64ToUint8Array('AQID-_8');
		expect(Array.from(bytes)).toEqual([1, 2, 3, 251, 255]);
	});

	it('reports unsupported when the browser has no PushManager', () => {
		vi.stubGlobal('Notification', undefined);
		expect(currentPushPermissionState()).toBe('unsupported');
	});

	it('requests permission, subscribes the SW and registers the endpoint', async () => {
		const subscription = fakeSubscription();
		const pushManager = {
			getSubscription: vi.fn().mockResolvedValue(null),
			subscribe: vi.fn().mockResolvedValue(subscription),
		};
		const registration = { active: true, pushManager };
		const NotificationMock = {
			permission: 'default',
			requestPermission: vi.fn().mockResolvedValue('granted'),
		};
		vi.stubGlobal('Notification', NotificationMock);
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
		vi.stubGlobal('PushManager', function PushManager() {});

		const result = await enablePushNotifications();

		expect(result).toEqual({ state: 'granted' });
		expect(pushManager.subscribe).toHaveBeenCalledWith({
			userVisibleOnly: true,
			applicationServerKey: expect.any(Uint8Array),
		});
		expect(apiMock.subscribePush).toHaveBeenCalledWith({
			endpoint: 'https://push.example/sub-1',
			keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
			userAgent: 'Android Chrome',
		});
	});

	it('returns denied without subscribing when permission is refused', async () => {
		const registration = {
			active: true,
			pushManager: {
				getSubscription: vi.fn(),
				subscribe: vi.fn(),
			},
		};
		vi.stubGlobal('Notification', {
			permission: 'default',
			requestPermission: vi.fn().mockResolvedValue('denied'),
		});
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
		vi.stubGlobal('PushManager', function PushManager() {});

		const result = await enablePushNotifications();

		expect(result).toEqual({ state: 'denied' });
		expect(registration.pushManager.subscribe).not.toHaveBeenCalled();
		expect(apiMock.subscribePush).not.toHaveBeenCalled();
	});

	it('detaches the current browser subscription from the server on logout', async () => {
		const subscription = fakeSubscription();
		const registration = {
			pushManager: { getSubscription: vi.fn().mockResolvedValue(subscription) },
		};
		vi.stubGlobal('Notification', { permission: 'granted' });
		Object.defineProperty(globalThis, 'navigator', {
			configurable: true,
			value: {
				userAgent: 'Android Chrome',
				serviceWorker: {
					getRegistration: vi.fn().mockResolvedValue(registration),
				},
			},
		});
		vi.stubGlobal('PushManager', function PushManager() {});

		await detachPushSubscriptionFromServer();

		expect(apiMock.unsubscribePush).toHaveBeenCalledWith('https://push.example/sub-1');
		expect(subscription.unsubscribe).not.toHaveBeenCalled();
	});
});
