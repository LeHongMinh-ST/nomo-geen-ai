<script lang="ts">
	import {
		ActionSheet,
		type ActionSheetItem,
		Card,
		PageHeader,
		SettingRow,
		Switch,
	} from '#lib/components';
	import {
		type AppSettings,
		applyTextScale,
		loadAppSettings,
		saveAppSettings,
		voiceRegionLabels,
	} from '#lib/kernel/settings/app-settings';
	import { profileRoutes, settingsCopy } from '../constants';

	let settings = $state<AppSettings>(loadAppSettings());
	let regionSheetOpen = $state(false);

	const regionItems: ActionSheetItem[] = [
		{ value: 'bac', label: voiceRegionLabels.bac, icon: 'giong-noi' },
		{ value: 'trung', label: voiceRegionLabels.trung, icon: 'giong-noi' },
		{ value: 'nam', label: voiceRegionLabels.nam, icon: 'giong-noi' },
	];

	$effect(() => {
		const snapshot: AppSettings = { ...settings };
		applyTextScale(snapshot.largeText);
		saveAppSettings(snapshot);
	});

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
		<Card class="divide-y divide-line-soft rounded-[22px] p-0 shadow-lift-1">
			<div class="px-4 py-2.5">
				<Switch
					checked={settings.largeText}
					label={settingsCopy.largeTextTitle}
					description={settingsCopy.largeTextDescription}
					onchange={(checked) => (settings.largeText = checked)}
				/>
			</div>
			<div class="px-4 py-2.5">
				<Switch
					checked={settings.readAnswers}
					label={settingsCopy.readAnswersTitle}
					description={settingsCopy.readAnswersDescription}
					onchange={(checked) => (settings.readAnswers = checked)}
				/>
			</div>
			<div class="px-4 py-2.5">
				<Switch
					checked={settings.notifications}
					label={settingsCopy.notificationsTitle}
					description={settingsCopy.notificationsDescription}
					onchange={(checked) => (settings.notifications = checked)}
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
