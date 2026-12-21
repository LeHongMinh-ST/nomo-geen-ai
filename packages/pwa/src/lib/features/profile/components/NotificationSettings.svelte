<script lang="ts">
	import { InlineBanner, Switch } from '#lib/components';
	import { cn } from '#lib/utils/cn';
	import { profileComponentsCopy } from '../constants';
	import type { NotificationPreferences } from '../types';

	interface Props {
		value: NotificationPreferences;
		disabled?: boolean;
		error?: string;
		class?: string;
		onchange?: (value: NotificationPreferences) => void;
	}

	let {
		value,
		disabled = false,
		error,
		class: className = '',
		onchange
	}: Props = $props();

	const copy = profileComponentsCopy.notificationSettings;

	function update(patch: Partial<NotificationPreferences>) {
		if (disabled) return;
		onchange?.({ ...value, ...patch });
	}
</script>

<section class={cn('flex flex-col gap-3', className)} aria-label={copy.title}>
	<div class="flex flex-col gap-0.5">
		<h2 class="type-section m-0 text-ink">{copy.title}</h2>
		<p class="m-0 type-caption text-ink-2">{copy.subtitle}</p>
	</div>

	{#if error}
		<InlineBanner tone="danger" description={error} />
	{/if}

	<div
		class="flex flex-col divide-y divide-line-soft rounded-[22px] bg-white px-4"
		style="box-shadow: 0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07)"
	>
		<div class="py-2.5">
			<Switch
				checked={value.enabled}
				label={copy.masterLabel}
				description={copy.masterDescription}
				{disabled}
				onchange={(checked) => update({ enabled: checked })}
			/>
		</div>
		<div class="py-2.5">
			<Switch
				checked={value.weather}
				label={copy.weatherLabel}
				description={copy.weatherDescription}
				disabled={disabled || !value.enabled}
				onchange={(checked) => update({ weather: checked })}
			/>
		</div>
		<div class="py-2.5">
			<Switch
				checked={value.schedule}
				label={copy.scheduleLabel}
				description={copy.scheduleDescription}
				disabled={disabled || !value.enabled}
				onchange={(checked) => update({ schedule: checked })}
			/>
		</div>
		<div class="py-2.5">
			<Switch
				checked={true}
				label={copy.safetyLabel}
				description={copy.safetyDescription}
				disabled
			/>
		</div>
		<div class="py-2.5">
			<Switch
				checked={value.community}
				label={copy.communityLabel}
				description={copy.communityDescription}
				disabled={disabled || !value.enabled}
				onchange={(checked) => update({ community: checked })}
			/>
		</div>
		<div class="py-2.5">
			<Switch
				checked={value.aiResults}
				label={copy.aiResultsLabel}
				description={copy.aiResultsDescription}
				disabled={disabled || !value.enabled}
				onchange={(checked) => update({ aiResults: checked })}
			/>
		</div>
	</div>

	{#if !value.enabled}
		<InlineBanner tone="warn" description={copy.offNote} />
	{/if}
</section>
