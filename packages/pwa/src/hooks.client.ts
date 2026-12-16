import { initWebVitals } from '#lib/perf/web-vitals';
import { installManager } from '#lib/pwa/install.svelte';

/**
 * SvelteKit client hook `init`: chạy một lần khi app khởi động trong browser.
 * Đăng ký service worker, đo web vitals và theo dõi khả năng cài PWA.
 */
export async function init(): Promise<void> {
	installManager.init();
	initWebVitals();

	if (!import.meta.env.PROD) return;

	// Virtual module chỉ dùng ở bản build production; dev không đăng ký SW.
	const { registerSW } = await import('virtual:pwa-register');
	registerSW({ immediate: true });
}
