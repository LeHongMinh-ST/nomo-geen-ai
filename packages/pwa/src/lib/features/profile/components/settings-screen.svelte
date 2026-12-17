<script lang="ts">
	import { onMount } from 'svelte';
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
		hasSavedAppSettings,
		loadAppSettings,
		saveAppSettings,
		voiceRegionLabels,
	} from '#lib/kernel/settings/app-settings';
	import { profileRoutes, settingsCopy } from '../constants';

	let settings = $state<AppSettings>(loadAppSettings());
	let regionSheetOpen = $state(false);
	let errorMessage = $state('');

	const regionItems: ActionSheetItem[] = [
		{ value: 'bac', label: voiceRegionLabels.bac, icon: 'giong-noi' },
		{ value: 'trung', label: voiceRegionLabels.trung, icon: 'giong-noi' },
		{ value: 'nam', label: voiceRegionLabels.nam, icon: 'giong-noi' },
	];

	onMount(() => {
		const household = authState.session?.household;
		if (!household || hasSavedAppSettings()) return;
		settings = {
			...settings,
			largeText: household.textScale === 'large',
			readAnswers: household.voiceEnabled,
			notifications: household.notifyWeather,
		};
	});

	$effect(() => {
		const snapshot: AppSettings = { ...settings };
		applyTextScale(snapshot.largeText);
		saveAppSettings(snapshot);
	});

	function updateSetting(key: 'largeText' | 'readAnswers' | 'notifications', checked: boolean): void {
		settings = { ...settings, [key]: checked };
		errorMessage = '';
		if (!authState.session) return;
		void updatePreferences({
			textScale: settings.largeText ? 'large' : 'normal',
			voiceEnabled: settings.readAnswers,
			notifyWeather: settings.notifications,
			notifyDiagnosis: settings.notifications,
			notifyCapture: settings.notifications,
		}).catch((error) => {
			errorMessage = apiErrorMessage(error);
		});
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
