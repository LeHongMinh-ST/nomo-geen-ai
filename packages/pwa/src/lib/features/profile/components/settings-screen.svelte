<script lang="ts">
	import { onMount } from 'svelte';
	import { Card, InlineBanner, PageHeader, Switch } from '#lib/components';
	import { authState, updatePreferences } from '#lib/features/auth';
	import {
		NotificationPermissionPrompt,
		notificationComponentsCopy,
		QuietHoursSetting,
	} from '#lib/features/notifications';
	import { apiErrorMessage } from '#lib/kernel/api';
	import {
		applyTextScale,
		loadAppSettings,
		saveAppSettings,
	} from '#lib/kernel/settings/app-settings';
	import {
		currentPushPermissionState,
		enablePushNotifications,
		type PushPermissionState,
		syncPushSubscription,
	} from '#lib/pwa/push';
	import { profileRoutes, settingsCopy } from '../constants';
	import type { NotificationPreferences } from '../types';
	import NotificationSettings from './NotificationSettings.svelte';

	interface SettingsState {
		largeText: boolean;
		readAnswers: boolean;
		notifications: NotificationPreferences;
		quietEnabled: boolean;
		quietStart: string;
		quietEnd: string;
	}

	const household = authState.session?.household;
	const settingsScope = household?.householdId;
	const local = loadAppSettings(settingsScope);
	const quietStartInitial = household?.quietHoursStart ?? '22:00';
	const quietEndInitial = household?.quietHoursEnd ?? '06:00';
	const quietEnabledInitial = Boolean(household?.quietHoursStart && household?.quietHoursEnd);

	function initialSettings(): SettingsState {
		if (!household) {
			return {
				largeText: local.largeText,
				readAnswers: local.readAnswers,
				notifications: {
					enabled: local.notifications,
					weather: local.notifications,
					schedule: local.notifications,
					safety: true,
					community: local.notifications,
					aiResults: local.notifications,
				},
				quietEnabled: false,
				quietStart: quietStartInitial,
				quietEnd: quietEndInitial,
			};
		}
		const enabled =
			household.notifyWeather ||
			household.notifyDiagnosis ||
			household.notifyCapture ||
			household.reminderEnabled;
		return {
			largeText: household.textScale === 'large',
			readAnswers: household.voiceEnabled,
			notifications: {
				enabled,
				weather: household.notifyWeather,
				schedule: household.reminderEnabled,
				safety: true,
				community: household.notifyCapture,
				aiResults: household.notifyDiagnosis,
			},
			quietEnabled: quietEnabledInitial,
			quietStart: quietStartInitial,
			quietEnd: quietEndInitial,
		};
	}

	function cloneSettings(value: SettingsState): SettingsState {
		return {
			...value,
			notifications: { ...value.notifications },
		};
	}

	const initial = initialSettings();
	let settings = $state<SettingsState>(cloneSettings(initial));
	let persisted = $state<SettingsState>(cloneSettings(initial));
	let quietError = $state('');
	let errorMessage = $state('');
	let savedMessage = $state('');
	let saving = $state(false);
	let pushState = $state<PushPermissionState>(currentPushPermissionState());
	let pushBusy = $state(false);
	let pushError = $state('');
	let syncInFlight = false;
	let pendingSync = false;

	onMount(() => {
		pushState = currentPushPermissionState();
		if (!settings.notifications.enabled) return;
		void syncPushSubscription().then((synced) => {
			if (synced) pushState = 'granted';
			else if (navigator.onLine) pushState = unregisteredPushState();
		});
	});

	/** Allowed by the phone but not saved on the server is still off: offer the button again. */
	function unregisteredPushState(): PushPermissionState {
		const permission = currentPushPermissionState();
		return permission === 'granted' ? 'default' : permission;
	}

	async function enablePush(): Promise<void> {
		if (pushBusy) return;
		pushBusy = true;
		pushError = '';
		try {
			const result = await enablePushNotifications();
			pushState = result.state;
		} catch (error) {
			pushError = apiErrorMessage(error);
			pushState = unregisteredPushState();
		} finally {
			pushBusy = false;
		}
	}

	const QUIET_HOURS_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

	$effect(() => {
		applyTextScale(settings.largeText);
		if (settingsScope) {
			saveAppSettings(
				{
					...local,
					largeText: settings.largeText,
					readAnswers: settings.readAnswers,
					notifications: settings.notifications.enabled,
				},
				settingsScope,
			);
		}
	});

	function validateQuietHours(): string {
		if (!settings.quietEnabled) return '';
		if (
			!QUIET_HOURS_PATTERN.test(settings.quietStart) ||
			!QUIET_HOURS_PATTERN.test(settings.quietEnd)
		) {
			return settingsCopy.quietHoursInvalid;
		}
		if (settings.quietStart === settings.quietEnd) {
			return notificationComponentsCopy.quietHours.sameTimeError;
		}
		return '';
	}

	function rollback(): void {
		settings = cloneSettings(persisted);
		quietError = '';
	}

	function notificationEnabled(notifications: NotificationPreferences): boolean {
		return notifications.enabled;
	}

	async function syncPreferences(): Promise<void> {
		if (!authState.session) return;
		quietError = validateQuietHours();
		if (quietError) return;
		if (syncInFlight) {
			pendingSync = true;
			return;
		}
		syncInFlight = true;
		saving = true;
		savedMessage = '';
		try {
			do {
				pendingSync = false;
				const snapshot: SettingsState = cloneSettings(settings);
				const master = notificationEnabled(snapshot.notifications);
				const quietStart = snapshot.quietEnabled ? snapshot.quietStart : null;
				const quietEnd = snapshot.quietEnabled ? snapshot.quietEnd : null;
				try {
					const result = await updatePreferences({
						textScale: snapshot.largeText ? 'large' : 'normal',
						voiceEnabled: snapshot.readAnswers,
						notifyWeather: master && snapshot.notifications.weather,
						notifyDiagnosis: master && snapshot.notifications.aiResults,
						notifyCapture: master && snapshot.notifications.community,
						reminderEnabled: master && snapshot.notifications.schedule,
						quietHoursStart: quietStart,
						quietHoursEnd: quietEnd,
					});
					const resultEnabled =
						result.notifyWeather ||
						result.notifyDiagnosis ||
						result.notifyCapture ||
						result.reminderEnabled;
					persisted = {
						largeText: result.textScale === 'large',
						readAnswers: result.voiceEnabled,
						notifications: {
							enabled: resultEnabled,
							weather: result.notifyWeather,
							schedule: result.reminderEnabled,
							safety: true,
							community: result.notifyCapture,
							aiResults: result.notifyDiagnosis,
						},
						quietEnabled: Boolean(result.quietHoursStart && result.quietHoursEnd),
						quietStart: result.quietHoursStart ?? snapshot.quietStart,
						quietEnd: result.quietHoursEnd ?? snapshot.quietEnd,
					};
					if (!pendingSync) {
						settings = cloneSettings(persisted);
						errorMessage = '';
						savedMessage = settingsCopy.saved;
					}
				} catch (error) {
					rollback();
					pendingSync = false;
					savedMessage = '';
					errorMessage = apiErrorMessage(error);
					break;
				}
			} while (pendingSync);
		} finally {
			syncInFlight = false;
			saving = false;
		}
	}

	function updateLargeText(checked: boolean): void {
		settings = { ...settings, largeText: checked };
		errorMessage = '';
		savedMessage = '';
		void syncPreferences();
	}

	function updateReadAnswers(checked: boolean): void {
		settings = { ...settings, readAnswers: checked };
		errorMessage = '';
		savedMessage = '';
		void syncPreferences();
	}

	function updateNotifications(next: NotificationPreferences): void {
		const turnedOn = next.enabled && !settings.notifications.enabled;
		const notifications = turnedOn
			? { ...next, weather: true, schedule: true, community: true, aiResults: true }
			: next;
		settings = { ...settings, notifications };
		errorMessage = '';
		savedMessage = '';
		void syncPreferences();
	}

	function updateQuietHours(next: { enabled: boolean; start: string; end: string }): void {
		settings = {
			...settings,
			quietEnabled: next.enabled,
			quietStart: next.start,
			quietEnd: next.end,
		};
		errorMessage = '';
		savedMessage = '';
		quietError = validateQuietHours();
		if (!quietError) void syncPreferences();
	}
</script>

<svelte:head>
	<title>{settingsCopy.metaTitle}</title>
	<meta name="description" content={settingsCopy.metaDescription} />
</svelte:head>

<div class="app-frame flex min-h-dvh flex-col bg-surface-board">
	<PageHeader title={settingsCopy.headerTitle} backHref={profileRoutes.profile} />

	<main class="safe-pb-page flex flex-col gap-4 px-5 pt-5">
		{#if errorMessage}
			<InlineBanner tone="danger" description={errorMessage} />
		{/if}
		{#if saving}
			<p class="m-0 type-caption text-ink-2" role="status">{settingsCopy.saving}</p>
		{:else if savedMessage}
			<p class="m-0 type-caption text-green-700" role="status">{savedMessage}</p>
		{/if}
		<Card
			class="divide-y divide-line-soft rounded-[22px] border-0 p-0"
			style="box-shadow: 0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07)"
		>
			<div class="px-4 py-2.5">
				<Switch
					checked={settings.largeText}
					label={settingsCopy.largeTextTitle}
					description={settingsCopy.largeTextDescription}
					onchange={updateLargeText}
				/>
			</div>
			<div class="px-4 py-2.5">
				<Switch
					checked={settings.readAnswers}
					label={settingsCopy.readAnswersTitle}
					description={settingsCopy.readAnswersDescription}
					onchange={updateReadAnswers}
				/>
			</div>
		</Card>

		<NotificationSettings
			value={settings.notifications}
			disabled={saving}
			onchange={updateNotifications}
		/>

		<NotificationPermissionPrompt
			state={pushState}
			loading={pushBusy}
			disabled={saving || !settings.notifications.enabled}
			error={pushError || undefined}
			onEnable={enablePush}
		/>

		<QuietHoursSetting
			enabled={settings.quietEnabled}
			start={settings.quietStart}
			end={settings.quietEnd}
			disabled={saving}
			error={quietError}
			onchange={updateQuietHours}
		/>
	</main>
</div>
