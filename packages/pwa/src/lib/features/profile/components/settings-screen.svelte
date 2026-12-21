<script lang="ts">
	import { Card, InlineBanner, PageHeader, Switch } from '#lib/components';
	import { authState, updatePreferences } from '#lib/features/auth';
	import { QuietHoursSetting } from '#lib/features/notifications';
	import { apiErrorMessage } from '#lib/kernel/api';
	import { applyTextScale, loadAppSettings, saveAppSettings } from '#lib/kernel/settings/app-settings';
	import { profileRoutes } from '../constants';

	interface SettingsSnapshot {
		largeText: boolean;
		voiceEnabled: boolean;
		notifications: boolean;
		reminderEnabled: boolean;
		quietEnabled: boolean;
		quietStart: string;
		quietEnd: string;
	}

	const household = authState.session?.household;
	const settingsScope = household?.householdId;
	const localSettings = loadAppSettings(settingsScope);

	function initialSnapshot(): SettingsSnapshot {
		const quietStart = household?.quietHoursStart ?? '22:00';
		const quietEnd = household?.quietHoursEnd ?? '06:00';
		return {
			largeText: household ? household.textScale === 'large' : localSettings.largeText,
			voiceEnabled: household?.voiceEnabled ?? true,
			notifications: household?.notifyWeather ?? localSettings.notifications,
			reminderEnabled: household?.reminderEnabled ?? true,
			quietEnabled: Boolean(household?.quietHoursStart || household?.quietHoursEnd),
			quietStart,
			quietEnd,
		};
	}

	const initial = initialSnapshot();
	let largeText = $state(initial.largeText);
	let voiceEnabled = $state(initial.voiceEnabled);
	let notifications = $state(initial.notifications);
	let reminderEnabled = $state(initial.reminderEnabled);
	let quietEnabled = $state(initial.quietEnabled);
	let quietStart = $state(initial.quietStart);
	let quietEnd = $state(initial.quietEnd);
	let quietError = $state('');
	let errorMessage = $state('');
	let saving = $state(false);
	let syncInFlight = false;
	let pendingSync = false;

	function snapshot(): SettingsSnapshot {
		return {
			largeText,
			voiceEnabled,
			notifications,
			reminderEnabled,
			quietEnabled,
			quietStart,
			quietEnd,
		};
	}

	let persisted = $state<SettingsSnapshot>(initial);

	function applyVisual(value: Pick<SettingsSnapshot, 'largeText'>): void {
		applyTextScale(value.largeText);
		if (settingsScope) {
			saveAppSettings(
				{
					largeText: value.largeText,
					readAnswers: voiceEnabled,
					notifications,
					voiceRegion: localSettings.voiceRegion,
				},
				settingsScope,
			);
		}
	}

	$effect(() => {
		applyTextScale(largeText);
		if (settingsScope) {
			saveAppSettings(
				{
					largeText,
					readAnswers: voiceEnabled,
					notifications,
					voiceRegion: localSettings.voiceRegion,
				},
				settingsScope,
			);
		}
	});

	function rollback(): void {
		largeText = persisted.largeText;
		voiceEnabled = persisted.voiceEnabled;
		notifications = persisted.notifications;
		reminderEnabled = persisted.reminderEnabled;
		quietEnabled = persisted.quietEnabled;
		quietStart = persisted.quietStart;
		quietEnd = persisted.quietEnd;
		applyVisual(persisted);
	}

	function validateQuietHours(): boolean {
		quietError = '';
		if (!quietEnabled) return true;
		if (!/^\d{2}:\d{2}$/.test(quietStart) || !/^\d{2}:\d{2}$/.test(quietEnd)) {
			quietError = 'Giờ yên lặng phải theo định dạng HH:mm.';
			return false;
		}
		if (quietStart === quietEnd) {
			quietError = 'Giờ bắt đầu và kết thúc không được trùng nhau.';
			return false;
		}
		return true;
	}

	async function syncPreferences(): Promise<void> {
		if (!authState.session || !validateQuietHours()) return;
		if (syncInFlight) {
			pendingSync = true;
			return;
		}
		syncInFlight = true;
		saving = true;
		try {
			do {
				pendingSync = false;
				if (!validateQuietHours()) break;
				const current = snapshot();
				try {
					const result = await updatePreferences({
						textScale: current.largeText ? 'large' : 'normal',
						voiceEnabled: current.voiceEnabled,
						notifyWeather: current.notifications,
						notifyDiagnosis: current.notifications,
						notifyCapture: current.notifications,
						reminderEnabled: current.reminderEnabled,
						quietHoursStart: current.quietEnabled ? current.quietStart : null,
						quietHoursEnd: current.quietEnabled ? current.quietEnd : null,
					});
					persisted = {
						largeText: result.textScale === 'large',
						voiceEnabled: result.voiceEnabled,
						notifications: result.notifyWeather,
						reminderEnabled: result.reminderEnabled ?? current.reminderEnabled,
						quietEnabled:
							result.quietHoursStart !== undefined || result.quietHoursEnd !== undefined
								? Boolean(result.quietHoursStart || result.quietHoursEnd)
								: current.quietEnabled,
						quietStart: result.quietHoursStart ?? current.quietStart,
						quietEnd: result.quietHoursEnd ?? current.quietEnd,
					};
					if (!pendingSync) {
						largeText = persisted.largeText;
						voiceEnabled = persisted.voiceEnabled;
						notifications = persisted.notifications;
						reminderEnabled = persisted.reminderEnabled;
						quietEnabled = persisted.quietEnabled;
						quietStart = persisted.quietStart;
						quietEnd = persisted.quietEnd;
						errorMessage = '';
						applyVisual(persisted);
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
			saving = false;
		}
	}

	function updateSimple(
		key: 'largeText' | 'voiceEnabled' | 'notifications' | 'reminderEnabled',
		checked: boolean,
	): void {
		if (key === 'largeText') largeText = checked;
		else if (key === 'voiceEnabled') voiceEnabled = checked;
		else if (key === 'notifications') notifications = checked;
		else reminderEnabled = checked;
		errorMessage = '';
		void syncPreferences();
	}

	function updateQuietHours(value: { enabled: boolean; start: string; end: string }): void {
		quietEnabled = value.enabled;
		quietStart = value.start;
		quietEnd = value.end;
		errorMessage = '';
		if (validateQuietHours()) void syncPreferences();
	}
</script>

<svelte:head>
	<title>Cài đặt — NomoGreen AI</title>
	<meta name="description" content="Cài đặt chữ to, giọng nói, thông báo và giờ yên lặng." />
</svelte:head>

<div class="app-frame flex min-h-dvh flex-col bg-surface-board">
	<PageHeader title="Cài đặt" backHref={profileRoutes.profile} class="bg-surface-board" />

	<main class="safe-pb-page flex flex-col gap-4 px-5 pt-5">
		{#if errorMessage}
			<InlineBanner tone="danger" description={errorMessage} />
		{/if}
		{#if saving}
			<p class="m-0 type-caption text-ink-2" role="status">Đang lưu cài đặt…</p>
		{/if}
		<Card class="divide-y divide-line-soft rounded-[22px] p-0 shadow-lift-1">
			<div class="px-4 py-2.5">
				<Switch
					checked={largeText}
					label="Chữ to"
					description="Để đọc dễ hơn trên điện thoại"
					onchange={(checked) => updateSimple('largeText', checked)}
				/>
			</div>
			<div class="px-4 py-2.5">
				<Switch
					checked={voiceEnabled}
					label="Giọng nói đọc câu trả lời"
					description="Tự phát câu trả lời của trợ lý AI khi bạn cần"
					onchange={(checked) => updateSimple('voiceEnabled', checked)}
				/>
			</div>
			<div class="px-4 py-2.5">
				<Switch
					checked={notifications}
					label="Thông báo"
					description="Cảnh báo thời tiết và kết quả chẩn đoán"
					onchange={(checked) => updateSimple('notifications', checked)}
				/>
			</div>
			<div class="px-4 py-2.5">
				<Switch
					checked={reminderEnabled}
					label="Nhắc lịch chăm sóc"
					description="Nhắc việc tưới, bón, tiêm phòng và thu hoạch theo kế hoạch"
					onchange={(checked) => updateSimple('reminderEnabled', checked)}
				/>
			</div>
		</Card>

		<Card class="p-4">
			<QuietHoursSetting
				bind:enabled={quietEnabled}
				bind:start={quietStart}
				bind:end={quietEnd}
				error={quietError}
				onchange={updateQuietHours}
			/>
		</Card>
	</main>
</div>
