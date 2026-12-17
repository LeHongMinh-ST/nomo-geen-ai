<script lang="ts">
	import {
		ActionSheet,
		type ActionSheetItem,
		Card,
		InlineBanner,
		PageHeader,
		SettingRow,
		Switch,
	} from '#lib/components';
	import { authState, updatePreferences } from '#lib/features/auth';
	import { apiErrorMessage } from '#lib/kernel/api';
	import {
		type AppSettings,
		applyTextScale,
		loadAppSettings,
		saveAppSettings,
		voiceRegionLabels,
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
	let regionSheetOpen = $state(false);
	let errorMessage = $state('');
	let syncInFlight = false;
	let pendingSync = false;

	const regionItems: ActionSheetItem[] = [
		{ value: 'bac', label: voiceRegionLabels.bac, icon: 'giong-noi' },
		{ value: 'trung', label: voiceRegionLabels.trung, icon: 'giong-noi' },
		{ value: 'nam', label: voiceRegionLabels.nam, icon: 'giong-noi' },
	];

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

	function updateSetting(key: 'largeText' | 'readAnswers' | 'notifications', checked: boolean): void {
		settings = { ...settings, [key]: checked };
		errorMessage = '';
		void syncPreferences();
	}

	function selectRegion(item: ActionSheetItem): void {
		if (item.value === 'bac' || item.value === 'trung' || item.value === 'nam') {
			settings.voiceRegion = item.value;
		}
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
					checked={settings.readAnswers}
					label={settingsCopy.readAnswersTitle}
					description={settingsCopy.readAnswersDescription}
					onchange={(checked) => updateSetting('readAnswers', checked)}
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

		<Card class="rounded-[22px] p-1.5 shadow-lift-1">
			<SettingRow
				title={settingsCopy.voiceTitle}
				description={settingsCopy.voiceDescription}
				valueText={voiceRegionLabels[settings.voiceRegion]}
				onclick={() => (regionSheetOpen = true)}
			/>
		</Card>
	</main>

	<ActionSheet
		bind:open={regionSheetOpen}
		title={settingsCopy.voiceSheetTitle}
		description={settingsCopy.voiceSheetDescription}
		items={regionItems}
		onselect={selectRegion}
	/>
</div>
