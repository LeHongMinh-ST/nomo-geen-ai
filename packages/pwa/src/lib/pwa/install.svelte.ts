export interface BeforeInstallPromptEvent extends Event {
	prompt(): Promise<void>;
	userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

/**
 * Quản lý hành vi cài PWA (beforeinstallprompt / appinstalled / display-mode).
 * Chỉ gọi init() một lần từ hooks.client.ts trong browser.
 */
class InstallManager {
	promptEvent = $state<BeforeInstallPromptEvent | null>(null);
	installed = $state(false);
	isStandalone = $state(false);
	isIos = $state(false);

	private initialized = false;
	private mediaQuery: MediaQueryList | null = null;

	get canInstall(): boolean {
		return this.promptEvent !== null;
	}

	get showIosInstallHint(): boolean {
		return this.isIos && !this.isStandalone && this.promptEvent === null;
	}

	init(): void {
		if (this.initialized || typeof window === 'undefined') return;
		this.initialized = true;

		this.mediaQuery = window.matchMedia('(display-mode: standalone)');
		const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
		this.isStandalone = this.mediaQuery.matches || iosStandalone;
		this.isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent);
		this.syncDisplayMode();

		window.addEventListener('beforeinstallprompt', this.handleBeforeInstallPrompt);
		window.addEventListener('appinstalled', this.handleAppInstalled);
		this.mediaQuery.addEventListener('change', this.handleDisplayModeChange);
	}

	dispose(): void {
		if (!this.initialized || typeof window === 'undefined') return;
		this.initialized = false;
		window.removeEventListener('beforeinstallprompt', this.handleBeforeInstallPrompt);
		window.removeEventListener('appinstalled', this.handleAppInstalled);
		this.mediaQuery?.removeEventListener('change', this.handleDisplayModeChange);
		this.mediaQuery = null;
	}

	async install(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
		const promptEvent = this.promptEvent;
		if (!promptEvent) return 'unavailable';

		await promptEvent.prompt();
		const choice = await promptEvent.userChoice;
		if (choice.outcome === 'accepted') {
			this.installed = true;
			this.promptEvent = null;
		}
		return choice.outcome;
	}

	private syncDisplayMode(): void {
		if (typeof document === 'undefined') return;
		document.documentElement.dataset.displayMode = this.isStandalone ? 'standalone' : 'browser';
	}

	private handleBeforeInstallPrompt = (event: Event): void => {
		event.preventDefault();
		this.promptEvent = event as BeforeInstallPromptEvent;
	};

	private handleAppInstalled = (): void => {
		this.promptEvent = null;
		this.installed = true;
	};

	private handleDisplayModeChange = (event: MediaQueryListEvent): void => {
		this.isStandalone = event.matches;
		this.syncDisplayMode();
	};
}

export const installManager = new InstallManager();
