/**
 * Web Push subscription helpers for the installed PWA.
 * The server owns the VAPID keys; the client only fetches the public key.
 */
import { api, type PushSubscribeRequest } from '#lib/kernel/api';

export type PushPermissionState = NotificationPermission | 'unsupported';

const SERVICE_WORKER_READY_TIMEOUT_MS = 10_000;

export function pushSupported(): boolean {
	return (
		typeof window !== 'undefined' &&
		'serviceWorker' in navigator &&
		'PushManager' in window &&
		'Notification' in window
	);
}

export function currentPushPermissionState(): PushPermissionState {
	return pushSupported() ? Notification.permission : 'unsupported';
}

/** VAPID public key is URL-safe base64; PushManager wants raw bytes. */
export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
	const padded = `${base64String}${'='.repeat((4 - (base64String.length % 4)) % 4)}`;
	const raw = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
	const buffer = new ArrayBuffer(raw.length);
	const output = new Uint8Array(buffer);
	for (let index = 0; index < raw.length; index += 1) {
		output[index] = raw.charCodeAt(index);
	}
	return output;
}

function keyToBase64Url(raw: ArrayBuffer): string {
	const bytes = new Uint8Array(raw);
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function subscriptionRequest(subscription: PushSubscription): PushSubscribeRequest {
	const json = subscription.toJSON();
	const keys = json.keys ?? {};
	const p256dh = keys.p256dh || keyToBase64Url(subscription.getKey('p256dh') ?? new ArrayBuffer(0));
	const auth = keys.auth || keyToBase64Url(subscription.getKey('auth') ?? new ArrayBuffer(0));
	if (!subscription.endpoint || !p256dh || !auth) {
		throw new Error('Không đọc được khóa đăng ký thông báo trên thiết bị.');
	}
	const userAgent =
		typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 255) : undefined;
	return { endpoint: subscription.endpoint, keys: { p256dh, auth }, userAgent };
}

async function getServiceWorkerRegistration(): Promise<ServiceWorkerRegistration> {
	const existing = await navigator.serviceWorker.getRegistration();
	if (!existing) {
		throw new Error('Ứng dụng chưa sẵn sàng nhận thông báo. Hãy tải lại trang rồi thử lại.');
	}
	if (existing.active) return existing;
	const timeout = Promise.withResolvers<never>();
	const timer = setTimeout(
		() => timeout.reject(new Error('Service worker chưa sẵn sàng. Hãy tải lại trang rồi thử lại.')),
		SERVICE_WORKER_READY_TIMEOUT_MS,
	);
	try {
		return await Promise.race([navigator.serviceWorker.ready, timeout.promise]);
	} finally {
		clearTimeout(timer);
	}
}

async function subscribeWithServer(
	registration: ServiceWorkerRegistration,
	publicKey: string,
): Promise<PushSubscription> {
	let subscription = await registration.pushManager.getSubscription();
	if (!subscription) {
		subscription = await registration.pushManager.subscribe({
			userVisibleOnly: true,
			applicationServerKey: urlBase64ToUint8Array(publicKey),
		});
	}
	await api.subscribePush(subscriptionRequest(subscription));
	return subscription;
}

/** Must be called from a user gesture so the browser can prompt for permission. */
export async function enablePushNotifications(): Promise<{ state: PushPermissionState }> {
	if (!pushSupported()) return { state: 'unsupported' };
	// Request permission before any network await: iOS Safari requires the
	// prompt to be triggered directly by the user gesture.
	const permission =
		Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
	if (permission !== 'granted') return { state: permission };
	const config = await api.getPushConfig();
	if (!config.enabled || !config.publicKey) {
		throw new Error('Máy chủ chưa bật thông báo đẩy trên thiết bị.');
	}
	const registration = await getServiceWorkerRegistration();
	await subscribeWithServer(registration, config.publicKey);
	return { state: 'granted' };
}

/**
 * Re-register an existing device subscription after login/app open when the
 * user already granted permission (no browser prompt).
 */
export async function syncPushSubscription(): Promise<boolean> {
	if (!pushSupported() || Notification.permission !== 'granted') return false;
	try {
		const config = await api.getPushConfig();
		if (!config.enabled || !config.publicKey) return false;
		const registration = await getServiceWorkerRegistration();
		await subscribeWithServer(registration, config.publicKey);
		return true;
	} catch {
		return false;
	}
}

/** Detach this device from the server account before logout; keeps browser permission. */
export async function detachPushSubscriptionFromServer(): Promise<void> {
	if (!pushSupported()) return;
	const registration = await navigator.serviceWorker.getRegistration();
	if (!registration) return;
	const subscription = await registration.pushManager.getSubscription();
	if (!subscription) return;
	await api.unsubscribePush(subscription.endpoint);
}
