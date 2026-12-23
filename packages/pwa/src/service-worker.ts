import { clientsClaim } from '@vite-pwa/workbox-swkit/core';
import {
	cleanupOutdatedCaches,
	createHandlerBoundToURL,
	type PrecacheEntry,
	precacheAndRoute,
} from '@vite-pwa/workbox-swkit/precaching';
import { NavigationRoute, registerRoute } from '@vite-pwa/workbox-swkit/routing';

interface PushMessageDataLike {
	json(): unknown;
	text(): string;
}

interface PushEventLike {
	data: PushMessageDataLike | null;
	waitUntil(promise: Promise<unknown>): void;
}

interface NotificationClickEventLike {
	notification: {
		close(): void;
		data?: unknown;
	};
	waitUntil(promise: Promise<unknown>): void;
}

interface ClientLike {
	focus(): Promise<ClientLike | null>;
	navigate?(url: string): Promise<ClientLike | null>;
}

interface ServiceWorkerScopeLike {
	__WB_MANIFEST: Array<PrecacheEntry | string>;
	skipWaiting(): Promise<void>;
	registration: {
		scope: string;
		showNotification(title: string, options?: Record<string, unknown>): Promise<void>;
	};
	clients: {
		matchAll(options: { type: 'window'; includeUncontrolled: boolean }): Promise<ClientLike[]>;
		openWindow(url: string): Promise<unknown>;
	};
	addEventListener(type: 'push', listener: (event: PushEventLike) => void): void;
	addEventListener(
		type: 'notificationclick',
		listener: (event: NotificationClickEventLike) => void,
	): void;
}

declare const self: ServiceWorkerScopeLike;

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
registerRoute(new NavigationRoute(createHandlerBoundToURL('200.html')));
void self.skipWaiting();
clientsClaim();

function asRecord(value: unknown): Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};
}

function stringValue(value: unknown): string | undefined {
	return typeof value === 'string' && value ? value : undefined;
}

function safeRelativeUrl(value: unknown): string {
	const raw = stringValue(value);
	return raw && /^\/(?!\/)/.test(raw) ? raw : '/notifications';
}

self.addEventListener('push', (event) => {
	let data: Record<string, unknown> = {};
	if (event.data) {
		try {
			data = asRecord(event.data.json());
		} catch {
			data = { title: 'NomoGreen', body: event.data.text() };
		}
	}
	const title = stringValue(data.title)?.trim() || 'NomoGreen';
	const tag = stringValue(data.tag) ?? stringValue(data.notificationId);
	const urgent = data.priority === 'URGENT' || data.category === 'SAFETY_ALERT';
	const options = {
		body: stringValue(data.body) ?? '',
		icon: '/icon-192.png',
		badge: '/icon-192.png',
		tag,
		renotify: Boolean(tag),
		requireInteraction: data.requireInteraction === true,
		vibrate: urgent ? [200, 100, 200] : [100],
		data: {
			url: safeRelativeUrl(data.url),
			notificationId: data.notificationId,
			category: data.category,
		},
	};
	event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const data = asRecord(event.notification.data);
	const targetUrl = new URL(safeRelativeUrl(data.url), self.registration.scope).href;
	event.waitUntil(
		(async () => {
			const windowClients = await self.clients.matchAll({
				type: 'window',
				includeUncontrolled: true,
			});
			for (const client of windowClients) {
				const focused = await client.focus();
				if (focused && client.navigate) {
					try {
						await client.navigate(targetUrl);
					} catch {
						// Client may be closing; opening a new window below is not needed.
					}
				}
				return;
			}
			await self.clients.openWindow(targetUrl);
		})(),
	);
});
