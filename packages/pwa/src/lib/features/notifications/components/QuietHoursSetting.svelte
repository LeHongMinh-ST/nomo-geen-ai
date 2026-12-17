<script lang="ts">
	import { InlineBanner, SelectCombobox, Switch } from '#lib/components';
	import { cn } from '#lib/utils/cn';
	import { notificationComponentsCopy, quietHoursHourOptions } from '../constants';

	interface Props {
		enabled?: boolean;
		start?: string;
		end?: string;
		disabled?: boolean;
		error?: string;
		class?: string;
		onchange?: (value: { enabled: boolean; start: string; end: string }) => void;
	}

	let {
		enabled = $bindable(true),
		start = $bindable('22:00'),
		end = $bindable('06:00'),
		disabled = false,
		error,
		class: className = '',
		onchange
	}: Props = $props();

	const copy = notificationComponentsCopy.quietHours;
	const sameTime = $derived(start === end);
	const validationError = $derived(error || (enabled && sameTime ? copy.sameTimeError : ''));

	function emit(patch: Partial<{ enabled: boolean; start: string; end: string }>) {
		onchange?.({ enabled, start, end, ...patch });
	}
</script>

<section class={cn('flex flex-col gap-3', className)} aria-label={copy.title}>
	<div class="flex flex-col gap-0.5">
		<h2 class="type-section m-0 text-ink">{copy.title}</h2>
		<p class="m-0 type-caption text-ink-2">{copy.subtitle}</p>
	</div>

	<div class="rounded-card border-[1.5px] border-card-border bg-white px-4 py-2.5">
		<Switch
			checked={enabled}
			label={copy.enableLabel}
			{disabled}
			onchange={(checked) => {
				enabled = checked;
				emit({ enabled: checked });
			}}
		/>
	</div>

	{#if enabled}
		<div class="grid grid-cols-2 gap-2">
			<SelectCombobox
				label={copy.startLabel}
				options={quietHoursHourOptions}
				value={start}
				searchable={false}
				{disabled}
				error={validationError || undefined}
				onchange={(next) => {
					start = next;
					emit({ start: next });
				}}
			/>
			<SelectCombobox
				label={copy.endLabel}
				options={quietHoursHourOptions}
				value={end}
				searchable={false}
				{disabled}
				onchange={(next) => {
					end = next;
					emit({ end: next });
				}}
			/>
		</div>
		{#if validationError && !sameTime}
			<InlineBanner tone="danger" description={validationError} />
		{/if}
		<p class="m-0 rounded-block border border-mint-200 bg-mint-50 px-3 py-2 type-caption text-green-700" role="status">
			{copy.summary(start, end)}
		</p>
		<p class="m-0 type-caption text-ink-2">{copy.safetyNote}</p>
	{/if}
</section>
