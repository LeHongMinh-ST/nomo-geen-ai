<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { cn } from '#lib/utils/cn';
	import { defaultTaskNeedsAiCheck, farmCopy } from '../constants';
	import type { TodayTask } from '../types';

	interface Props {
		task: TodayTask;
		disabled?: boolean;
		onToggleDone?: (task: TodayTask) => void;
		onCheckWithAi?: (task: TodayTask) => void;
		onOpen?: (task: TodayTask) => void;
		onSkip?: (task: TodayTask) => void;
		highlighted?: boolean;
		class?: string;
	}

	let {
		task,
		disabled = false,
		onToggleDone,
		onCheckWithAi,
		onOpen,
		onSkip,
		highlighted = false,
		class: className = ''
	}: Props = $props();

	const copy = farmCopy.tasks;
	const status = $derived(task.status ?? 'pending');
	const isDone = $derived(status === 'done');
	const isSafetyTask = $derived(
		task.safetyRequired === true ||
			(task.requiresAiCheck ?? defaultTaskNeedsAiCheck(task.action)),
	);
	const actionLabel = $derived(task.action ? copy.actionLabels[task.action] : undefined);
	const actionIcon = $derived(task.action ? copy.actionIcons[task.action] : 'lich');
	const domainLabel = $derived(task.domain ? farmCopy.common.domains[task.domain] : undefined);
	const domainIcon = $derived(task.domain ? farmCopy.common.domainIcons[task.domain] : undefined);
</script>

<article
	class={cn(
		'flex flex-col gap-2.5 rounded-block border-[1.5px] bg-white p-3 text-ink',
		isDone ? 'border-mint-200 bg-surface-tint' : 'border-card-border',
		highlighted ? 'ring-2 ring-green-600 ring-offset-2' : '',
		className
	)}
	data-task-id={task.id}
	data-task-status={status}
	data-safety-required={task.safetyRequired ? 'true' : undefined}
	data-highlighted={highlighted ? 'true' : undefined}
>
	<div class="flex items-start gap-3">
		{#if isSafetyTask}
			<span
				class={cn(
					'flex size-12 shrink-0 items-center justify-center rounded-icon-tile border',
					isDone
						? 'border-mint-200 bg-mint-100 text-green-700'
						: 'border-divider bg-mint-50 text-green-700'
				)}
				aria-hidden="true"
			>
				<Icon name={isDone ? 'check' : actionIcon} size={23} strokeWidth={1.85} />
			</span>
		{:else}
			<button
				type="button"
				class={cn(
					'flex size-12 shrink-0 items-center justify-center rounded-pill border-[1.5px] transition-colors disabled:cursor-not-allowed disabled:opacity-60',
					isDone
						? 'border-green-600 bg-green-600 text-white'
						: 'border-card-border bg-white text-transparent active:bg-mint-50'
				)}
				aria-pressed={isDone}
				aria-label={isDone ? copy.undoDone(task.title) : copy.checkDone(task.title)}
				disabled={disabled || !onToggleDone}
				onclick={() => {
					if (disabled) return;
					onToggleDone?.(task);
				}}
			>
				<Icon name="check" size={22} strokeWidth={2.5} />
			</button>
		{/if}

		<div class="flex min-w-0 flex-1 flex-col gap-1">
			<div class="flex flex-wrap items-center gap-x-2 gap-y-1">
				<span class="text-13 font-semibold text-ink-2">{task.timeLabel}</span>
				{#if domainLabel && domainIcon}
					<span
						class="inline-flex items-center gap-1 rounded-pill border border-mint-200 bg-mint-50 px-2 py-0.5 text-12 font-medium text-green-700"
					>
						<Icon name={domainIcon} size={13} strokeWidth={1.75} />
						{domainLabel}
					</span>
				{/if}
				{#if actionLabel}
					<span class="type-caption text-ink-2">{actionLabel}</span>
				{/if}
				{#if status === 'done'}
					<Badge tone="safe" compact>{copy.done}</Badge>
				{:else if status === 'overdue'}
					<Badge tone="warn" compact>{copy.overdue}</Badge>
				{:else if status === 'skipped'}
					<Badge tone="neutral" compact>{copy.skipped}</Badge>
				{/if}
				{#if task.safetyRequired && !isDone}
					<Badge tone="warn" compact>{copy.safetyRequiredLabel}</Badge>
				{/if}
				{#if task.syncState === 'pending'}
					<span class="type-caption text-blue-600">{farmCopy.common.syncPending}</span>
				{:else if task.syncState === 'failed'}
					<span class="type-caption text-red-ink">{farmCopy.common.syncFailed}</span>
				{/if}
			</div>

			<p class="m-0 text-16 font-medium text-ink">{task.title}</p>
			{#if task.targetName}
				<span class="type-caption text-ink-2">{task.targetName}</span>
			{/if}
			{#if task.note}
				<span class="type-caption text-ink-2">{task.note}</span>
			{/if}
			{#if isDone && task.doneAt}
				<span class="type-caption text-green-700">
					{copy.doneAt(task.doneAt)}{task.doneBy ? ` · ${task.doneBy}` : ''}
				</span>
			{/if}
			{#if isSafetyTask && !isDone}
				<span class="type-caption text-ink-2">{copy.aiHint}</span>
			{/if}
		</div>
	</div>

	{#if (isSafetyTask && !isDone) || onSkip || onOpen}
		<div class="flex flex-wrap gap-2">
			{#if isSafetyTask && !isDone && onCheckWithAi}
				<Button
					variant="tonal-green"
					size="m"
					disabled={disabled}
					onclick={() => onCheckWithAi(task)}
				>
					<Icon name="sparkle" size={18} strokeWidth={1.75} />
					{copy.checkWithAi}
				</Button>
			{/if}
			{#if onSkip && !isDone && !isSafetyTask}
				<Button variant="tonal-blue" size="m" disabled={disabled} onclick={() => onSkip(task)}>
					{copy.skip}
				</Button>
			{/if}
			{#if onOpen}
				<Button variant="tonal-green" size="m" disabled={disabled} onclick={() => onOpen(task)}>
					{farmCopy.common.view}
				</Button>
			{/if}
		</div>
	{/if}
</article>
