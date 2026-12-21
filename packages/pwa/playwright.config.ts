import { defineConfig } from '@playwright/test';

const port = Number(process.env.E2E_PWA_PORT ?? 4173);
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
	testDir: './tests/e2e',
	fullyParallel: true,
	forbidOnly: Boolean(process.env.CI),
	retries: process.env.CI ? 2 : 0,
	reporter: 'list',
	use: {
		baseURL,
		viewport: { width: 390, height: 844 },
		deviceScaleFactor: 2,
		hasTouch: true,
		isMobile: true,
		trace: 'on-first-retry',
		permissions: ['microphone', 'camera'],
		launchOptions: {
			args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
		},
	},
	webServer: {
		command: `pnpm build && pnpm preview --host 127.0.0.1 --port ${port}`,
		url: `${baseURL}/design-system`,
		reuseExistingServer: !process.env.CI,
		timeout: 180_000,
		env: {
			API_BASE_URL: process.env.E2E_API_BASE_URL ?? 'http://127.0.0.1:3000/api/v1',
			PORT: String(port),
		},
	},
});
