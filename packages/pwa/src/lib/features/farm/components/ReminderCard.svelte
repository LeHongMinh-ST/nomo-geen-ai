<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { cn } from '#lib/utils/cn';
	import { farmCopy } from '../constants';
	import type { ReminderData } from '../types';

	interface Props {
		reminder: ReminderData;
		disabled?: boolean;
		onToggleDone?: (reminder: ReminderData) => void;
		onCheckWithAi?: (reminder: ReminderData) => void;
		onEdit?: (reminder: ReminderData) => void;
		onSkip?: (reminder: ReminderData) => void;
		class?: string;
	}

	let {
		reminder,
		disabled = false,
		onToggleDone,
		onCheckWithAi,
		onEdit,
		onSkip,
		class: className = ''
	}: Props = $props();

	const copy = farmCopy.reminders;
	const status = $derived(reminder.status ?? 'upcoming');
	const isDone = $derived(status === 'done');
	const kindLabel = $derived(reminder.kind === 'template' ? copy.templateKind : copy.freeKind);
</script>

<article
	class={cn(
		'flex flex-col gap-2.5 rounded-card border-[1.5px] bg-white p-4 text-ink',
		isDone ? 'border-mint-200 bg-surface-tint' : 'border-card-border',
		className
	)}
	data-reminder-status={status}
>
	<header class="flex items-start gap-3">
		<span
			class="flex size-11 shrink-0 items-center justify-center rounded-icon-tile-sm border border-divider bg-mint-50 text-green-700"
		>
			<Icon name={reminder.skipWhenRain ? 'mua' : 'lich'} size={21} strokeWidth={1.75} />
		</span>
		<div class="flex min-w-0 flex-1 flex-col gap-0.5">
			<div class="flex flex-wrap items-center gap-1.5">
				<span class="type-caption text-ink-2">{kindLabel}</span>
				{#if status === 'done'}
					<Badge tone="safe" compact>{copy.statusLabels.done}</Badge>
				{:else if status === 'skipped_rain'}
					<Badge tone="info" compact icon="mua">{copy.statusLabels.skipped_rain}</Badge>
				{:else if status === 'overdue'}
					<Badge tone="warn" compact>{copy.statusLabels.overdue}</Badge>
				{/if}
				{#if reminder.enabled === false}
					<Badge tone="neutral" compact>{copy.disabledReminder}</Badge>
				{/if}
			</div>
			<h3 class="type-card-title m-0 text-ink">{reminder.title}</h3>
			{#if reminder.targetName}
				<span class="type-caption text-ink-2">{reminder.targetName}</span>
			{/if}
		</div>
	</header>

	<div class="flex flex-wrap items-center gap-x-3 gap-y-1 type-caption text-ink-2">
		{#if reminder.timeLabel}
			<span class="inline-flex items-center gap-1">
				<Icon name="clock" size={14} strokeWidth={1.75} />
				{copy.timeLabel}: <span class="font-medium text-ink">{reminder.timeLabel}</span>
			</span>
		{/if}
		{#if reminder.dateLabel}
			<span class="inline-flex items-center gap-1">
				<Icon name="lich" size={14} strokeWidth={1.75} />
				{reminder.dateLabel}
			</span>
		{/if}
		{#if reminder.repeatLabel}
			<span class="inline-flex items-center gap-1">
				<Icon name="history" size={14} strokeWidth={1.75} />
				{copy.repeatLabel}: <span class="font-medium text-ink">{reminder.repeatLabel}</span>
			</span>
		{/if}
	</div>

	{#if reminder.skipWhenRain}
		<p class="m-0 flex items-start gap-1.5 type-caption text-ink-2">
			<Icon name="mua" size={15} strokeWidth={1.75} class="mt-0.5 shrink-0 text-blue-600" />
			<span>{copy.skipWhenRain} — {copy.skipWhenRainHint}</span>
		</p>
	{/if}

	{#if status === 'skipped_rain' && reminder.rainSkippedReason}
		<p class="m-0 type-caption text-ink-2">{reminder.rainSkippedReason}</p>
	{/if}
	{#if isDone && reminder.doneAtLabel}
		<p class="m-0 type-caption text-green-700">{reminder.doneAtLabel}</p>
	{/if}
	{#if reminder.note}
		<p class="m-0 type-caption text-ink-2">{reminder.note}</p>
	{/if}
	{#if reminder.requiresAiCheck && !isDone}
		<p class="m-0 type-caption text-ink-2">{copy.aiHint}</p>
	{/if}

	{#if (reminder.requiresAiCheck && !isDone) || (!reminder.requiresAiCheck && !isDone) || isDone || onEdit}
		<div class="flex flex-wrap gap-2">
			{#if reminder.requiresAiCheck && !isDone && onCheckWithAi}
				<Button
					variant="tonal-green"
					size="m"
					{disabled}
					onclick={() => onCheckWithAi(reminder)}
				>
					<Icon name="sparkle" size={18} strokeWidth={1.75} />
					{copy.checkWithAi}
				</Button>
			{/if}
			{#if !reminder.requiresAiCheck && onToggleDone}
				<Button
					variant="tonal-green"
					size="m"
					{disabled}
					onclick={() => onToggleDone(reminder)}
				>
					<Icon name={isDone ? 'history' : 'check'} size={18} strokeWidth={1.9} />
					{isDone ? copy.undoCta : copy.doneCta}
				</Button>
			{/if}
			{#if !isDone && onSkip}
				<Button variant="tonal-blue" size="m" {disabled} onclick={() => onSkip(reminder)}>
					{copy.skipCta}
				</Button>
			{/if}
			{#if onEdit}
				<Button variant="tonal-green" size="m" {disabled} onclick={() => onEdit(reminder)}>
					{farmCopy.common.edit}
				</Button>
			{/if}
		</div>
	{/if}
</article>
