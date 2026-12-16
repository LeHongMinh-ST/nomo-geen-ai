import { describe, expect, it, vi } from 'vitest';
import {
	installManager,
	type BeforeInstallPromptEvent
} from '../install.svelte';

describe('installManager', () => {
	it('gọi prompt(), ghi nhận accepted và ẩn nút cài', async () => {
		const prompt = vi.fn().mockResolvedValue(undefined);
		installManager.promptEvent = {
			prompt,
			userChoice: Promise.resolve({ outcome: 'accepted', platform: 'web' })
		} as unknown as BeforeInstallPromptEvent;

		expect(installManager.canInstall).toBe(true);
		const outcome = await installManager.install();

		expect(prompt).toHaveBeenCalledOnce();
		expect(outcome).toBe('accepted');
		expect(installManager.installed).toBe(true);
		expect(installManager.canInstall).toBe(false);

		installManager.promptEvent = null;
		installManager.installed = false;
	});
});
