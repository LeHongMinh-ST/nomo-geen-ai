/** Cài đặt người dùng lưu cục bộ trên thiết bị (chưa cần backend). */
export type VoiceRegion = 'bac' | 'trung' | 'nam';

export interface AppSettings {
	largeText: boolean;
	readAnswers: boolean;
	notifications: boolean;
	voiceRegion: VoiceRegion;
}

export const defaultAppSettings: AppSettings = {
	largeText: false,
	readAnswers: true,
	notifications: true,
	voiceRegion: 'bac',
};

export const voiceRegionLabels: Record<VoiceRegion, string> = {
	bac: 'Miền Bắc',
	trung: 'Miền Trung',
	nam: 'Miền Nam',
};

export const voiceRegionDescriptions: Record<VoiceRegion, string> = {
	bac: 'Giọng chuẩn Hà Nội',
	trung: 'Giọng chuẩn Huế / Đà Nẵng',
	nam: 'Giọng chuẩn Sài Gòn',
};

const STORAGE_KEY_PREFIX = 'nomogreen-settings-v1';

function storageKey(scope?: string): string {
	return scope ? `${STORAGE_KEY_PREFIX}:${scope}` : STORAGE_KEY_PREFIX;
}

/** True when this account/household already has explicit settings on this device. */
export function hasSavedAppSettings(scope?: string): boolean {
	try {
		return typeof window !== 'undefined' && window.localStorage.getItem(storageKey(scope)) !== null;
	} catch {
		return false;
	}
}

function isVoiceRegion(value: unknown): value is VoiceRegion {
	return value === 'bac' || value === 'trung' || value === 'nam';
}

/** Đọc cài đặt đã lưu; dữ liệu hỏng hoặc thiếu trường quay về mặc định. */
export function loadAppSettings(scope?: string): AppSettings {
	if (typeof window === 'undefined') return { ...defaultAppSettings };
	try {
		const raw = window.localStorage.getItem(storageKey(scope));
		if (!raw) return { ...defaultAppSettings };
		const parsed: unknown = JSON.parse(raw);
		if (!parsed || typeof parsed !== 'object') return { ...defaultAppSettings };
		const value = parsed as Partial<Record<keyof AppSettings, unknown>>;
		return {
			largeText:
				typeof value.largeText === 'boolean' ? value.largeText : defaultAppSettings.largeText,
			readAnswers:
				typeof value.readAnswers === 'boolean' ? value.readAnswers : defaultAppSettings.readAnswers,
			notifications:
				typeof value.notifications === 'boolean'
					? value.notifications
					: defaultAppSettings.notifications,
			voiceRegion: isVoiceRegion(value.voiceRegion)
				? value.voiceRegion
				: defaultAppSettings.voiceRegion,
		};
	} catch {
		return { ...defaultAppSettings };
	}
}

export function saveAppSettings(settings: AppSettings, scope?: string): void {
	if (typeof window === 'undefined') return;
	try {
		window.localStorage.setItem(storageKey(scope), JSON.stringify(settings));
	} catch {
		// Khi bộ nhớ trình duyệt đầy hoặc bị chặn, cài đặt vẫn dùng trong phiên hiện tại.
	}
}

export function clearAppSettings(scope?: string): void {
	if (typeof window === 'undefined') return;
	try {
		window.localStorage.removeItem(storageKey(scope));
	} catch {
		// Ignore storage cleanup failures.
	}
}

export function applyTextScale(enabled: boolean): void {
	if (typeof document === 'undefined') return;
	if (enabled) document.documentElement.dataset.textScale = 'large';
	else delete document.documentElement.dataset.textScale;
}
