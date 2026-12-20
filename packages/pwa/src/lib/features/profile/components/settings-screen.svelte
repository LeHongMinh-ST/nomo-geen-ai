<script lang="ts">
	import { Card, InlineBanner, PageHeader, Switch } from '#lib/components';
	import { authState, updatePreferences } from '#lib/features/auth';
	import { apiErrorMessage } from '#lib/kernel/api';
	import {
		type AppSettings,
		applyTextScale,
		loadAppSettings,
		saveAppSettings,
	} from '#lib/kernel/settings/app-settings';
	import { profileRoutes, settingsCopy } from '../constants';

	const household = authState.session?.household;
	const settingsScope = household?.householdId;

	function initialSettings(): AppSettings {
		const local = loadAppSettings(settingsScope);
		if (!household) return local;
		return {
			...local,
			largeText: household.textScale === 'large',
			readAnswers: household.voiceEnabled,
			notifications: household.notifyWeather,
		};
	}

	const initial = initialSettings();
	let settings = $state<AppSettings>({ ...initial });
	let persisted = $state<AppSettings>({ ...initial });
	let errorMessage = $state('');
	let syncInFlight = false;
	let pendingSync = false;

	$effect(() => {
		const snapshot: AppSettings = { ...settings };
		applyTextScale(snapshot.largeText);
		if (settingsScope) saveAppSettings(snapshot, settingsScope);
	});

	function rollback(): void {
		settings = { ...persisted, voiceRegion: settings.voiceRegion };
	}

	async function syncPreferences(): Promise<void> {
		if (!authState.session) return;
		if (syncInFlight) {
			pendingSync = true;
			return;
		}
		syncInFlight = true;
		try {
			do {
				pendingSync = false;
				const snapshot: AppSettings = { ...settings };
				try {
					const result = await updatePreferences({
						textScale: snapshot.largeText ? 'large' : 'normal',
						voiceEnabled: snapshot.readAnswers,
						notifyWeather: snapshot.notifications,
						notifyDiagnosis: snapshot.notifications,
						notifyCapture: snapshot.notifications,
					});
					persisted = {
						...persisted,
						largeText: result.textScale === 'large',
						readAnswers: result.voiceEnabled,
						notifications: result.notifyWeather,
					};
					if (!pendingSync) {
						settings = { ...persisted, voiceRegion: settings.voiceRegion };
						errorMessage = '';
					}
				} catch (error) {
					rollback();
					pendingSync = false;
					errorMessage = apiErrorMessage(error);
					break;
				}
			} while (pendingSync);
		} finally {
			syncInFlight = false;
		}
	}

	function updateSetting(key: 'largeText' | 'notifications', checked: boolean): void {
		settings = { ...settings, [key]: checked };
		errorMessage = '';
		void syncPreferences();
	}
</script>

<svelte:head>
	<title>{settingsCopy.metaTitle}</title>
	<meta name="description" content={settingsCopy.metaDescription} />
</svelte:head>

<div class="app-frame flex min-h-dvh flex-col bg-surface-board">
	<PageHeader title={settingsCopy.headerTitle} backHref={profileRoutes.profile} class="bg-surface-board" />

	<main class="safe-pb-page flex flex-col gap-4 px-5 pt-5">
		{#if errorMessage}
			<InlineBanner tone="danger" description={errorMessage} />
		{/if}
		<Card class="divide-y divide-line-soft rounded-[22px] p-0 shadow-lift-1">
			<div class="px-4 py-2.5">
				<Switch
					checked={settings.largeText}
					label={settingsCopy.largeTextTitle}
					description={settingsCopy.largeTextDescription}
					onchange={(checked) => updateSetting('largeText', checked)}
				/>
			</div>
			<div class="px-4 py-2.5">
				<Switch
					checked={settings.notifications}
					label={settingsCopy.notificationsTitle}
					description={settingsCopy.notificationsDescription}
					onchange={(checked) => updateSetting('notifications', checked)}
				/>
			</div>
		</Card>

	</main>

</div>
