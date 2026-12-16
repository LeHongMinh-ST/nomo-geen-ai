import { type Metric, onCLS, onFCP, onINP, onLCP, onTTFB } from 'web-vitals';
import { dev } from '$app/env';

export type WebVitalsReporter = (metric: Metric) => void;

/**
 * Đo Core Web Vitals theo kế hoạch §3.9.2 (web-vitals + Lighthouse CI).
 * Reporter mặc định log ở dev; khi có backend telemetry truyền reporter vào.
 */
export function initWebVitals(report?: WebVitalsReporter): void {
	const handle = (metric: Metric) => {
		report?.(metric);
		if (dev) {
			console.debug(`[web-vitals] ${metric.name}: ${Math.round(metric.value)} (${metric.rating})`);
		}
	};
	onCLS(handle);
	onINP(handle);
	onLCP(handle);
	onFCP(handle);
	onTTFB(handle);
}
