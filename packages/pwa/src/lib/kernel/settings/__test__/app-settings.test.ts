import { beforeEach, describe, expect, it } from 'vitest';
import {
	applyTextScale,
	clearAppSettings,
	defaultAppSettings,
	hasSavedAppSettings,
	loadAppSettings,
	saveAppSettings,
} from '../app-settings';

describe('app settings', () => {
	beforeEach(() => {
		window.localStorage.clear();
		delete document.documentElement.dataset.textScale;
	});

	it('returns defaults when storage is empty or malformed', () => {
		expect(loadAppSettings()).toEqual(defaultAppSettings);

		window.localStorage.setItem('nomogreen-settings-v1', '{broken');
		expect(loadAppSettings()).toEqual(defaultAppSettings);

		window.localStorage.setItem('nomogreen-settings-v1', '{"largeText":"có","voiceRegion":"tây"}');
		expect(loadAppSettings()).toEqual(defaultAppSettings);
	});

	it('saves, reloads partial values and applies text scale', () => {
		window.localStorage.setItem(
			'nomogreen-settings-v1',
			JSON.stringify({ largeText: true, voiceRegion: 'trung' }),
		);
		expect(loadAppSettings()).toEqual({
			largeText: true,
			readAnswers: true,
			notifications: true,
			voiceRegion: 'trung',
		});

		saveAppSettings({ ...defaultAppSettings, notifications: false, voiceRegion: 'nam' });
		expect(loadAppSettings()).toMatchObject({ notifications: false, voiceRegion: 'nam' });

		applyTextScale(true);
		expect(document.documentElement.dataset.textScale).toBe('large');
		applyTextScale(false);
		expect(document.documentElement.dataset.textScale).toBeUndefined();
	});

	it('scopes saved settings by household so accounts do not share them', () => {
		expect(hasSavedAppSettings('hh-1')).toBe(false);
		saveAppSettings({ ...defaultAppSettings, largeText: true, voiceRegion: 'nam' }, 'hh-1');
		expect(hasSavedAppSettings('hh-1')).toBe(true);
		expect(loadAppSettings('hh-1')).toMatchObject({ largeText: true, voiceRegion: 'nam' });
		expect(loadAppSettings('hh-2')).toEqual(defaultAppSettings);

		clearAppSettings('hh-1');
		expect(hasSavedAppSettings('hh-1')).toBe(false);
		expect(loadAppSettings('hh-1')).toEqual(defaultAppSettings);
	});
});
