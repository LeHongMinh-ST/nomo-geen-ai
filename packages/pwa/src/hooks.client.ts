import { initWebVitals } from '#lib/perf/web-vitals';
import { installManager } from '#lib/pwa/install.svelte';
import { dev } from '$app/env';

/**
 * SvelteKit client hook `init`: chạy một lần khi app khởi động trong browser.
 * Không await tác vụ mạng ở đây để không làm trễ hydration.
 */
export function init(): void {
	installManager.init();
	initWebVitals();

	if (dev) return;

	// Virtual module chỉ có ở bản build production; import động là chủ đích để dev không đăng ký SW.
	// Không await: service worker cài nền sau khi app đã hydrate.
	void import('virtual:pwa-register')
		.then(({ registerSW }) => {
			registerSW({
				immediate: true,
				onRegisterError: (error) => console.warn('[pwa] Service worker registration failed', error),
			});
		})
		.catch((error) => console.warn('[pwa] Service worker module unavailable', error));
}
