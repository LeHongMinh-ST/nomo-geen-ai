<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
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
	class={className}
	data-task-id={task.id}
	data-task-status={status}
	data-safety-required={task.safetyRequired ? 'true' : undefined}
	data-highlighted={highlighted ? 'true' : undefined}
	style="display: flex; flex-direction: column; gap: 8px; padding: 11px 0; border-bottom: 1px solid #EEF3EF; color: #10261A; {highlighted
		? 'box-shadow: 0 0 0 2px #1E8B3C; border-radius: 14px; padding-inline: 8px; margin-inline: -8px;'
		: ''}"
>
	<div style="display: flex; align-items: flex-start; gap: 12px">
		{#if isSafetyTask}
			<span
				style="width: 40px; height: 40px; flex-shrink: 0; border-radius: 12px; display: flex; align-items: center; justify-content: center; color: #1B7A34; background: #FFFFFF; box-shadow: inset 0 0 0 1.5px #D6EEDC"
				aria-hidden="true"
			>
				<Icon name={isDone ? 'check' : actionIcon} size={20} strokeWidth={1.8} />
			</span>
		{:else}
			<button
				type="button"
				class="ng-btn size-12 flex shrink-0 items-center justify-center rounded-pill"
				aria-pressed={isDone}
				aria-label={isDone ? copy.undoDone(task.title) : copy.checkDone(task.title)}
				disabled={disabled || !onToggleDone}
				onclick={() => {
					if (disabled) return;
					onToggleDone?.(task);
				}}
				style="width: 40px; height: 40px; border-radius: 999px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; border: 1.5px solid {isDone
					? '#1E8B3C'
					: '#DCE6DF'}; background: {isDone
					? '#1E8B3C'
					: '#FFFFFF'}; color: {isDone ? '#FFFFFF' : 'transparent'};"
			>
				<Icon name="check" size={20} strokeWidth={2.5} />
			</button>
		{/if}

		<div style="display: flex; min-width: 0; flex: 1; flex-direction: column; gap: 2px">
			<p style="margin: 0; font-size: 16px; line-height: 22px; font-weight: 500; color: #10261A">
				{task.title}
			</p>
			<span style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 13px; line-height: 18px; color: #5F6F66">
				<span>{task.timeLabel}</span>
				{#if domainLabel && domainIcon}
					<span
						style="display: inline-flex; align-items: center; gap: 4px; border-radius: 999px; background: #E4F5E8; color: #1B7A34; padding: 1px 8px; font-size: 12px; font-weight: 600"
					>
						<Icon name={domainIcon} size={13} strokeWidth={1.75} />
						{domainLabel}
					</span>
				{/if}
				{#if actionLabel}
					<span>{actionLabel}</span>
				{/if}
			</span>
			{#if task.targetName}
				<span style="font-size: 13px; line-height: 18px; color: #5F6F66">{task.targetName}</span>
			{/if}
			{#if task.note}
				<span style="font-size: 13px; line-height: 18px; color: #5F6F66">{task.note}</span>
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
				<span style="font-size: 13px; color: #0A6FC2">{farmCopy.common.syncPending}</span>
			{:else if task.syncState === 'failed'}
				<span style="font-size: 13px; color: #B42318">{farmCopy.common.syncFailed}</span>
			{/if}
			{#if isDone && task.doneAt}
				<span style="font-size: 13px; color: #1B7A34">
					{copy.doneAt(task.doneAt)}{task.doneBy ? ` · ${task.doneBy}` : ''}
				</span>
			{/if}
			{#if isSafetyTask && !isDone}
				<span style="font-size: 13px; color: #5F6F66">{copy.aiHint}</span>
			{/if}
		</div>
	</div>

	{#if (isSafetyTask && !isDone) || onSkip || onOpen}
		<div style="display: flex; flex-wrap: wrap; gap: 8px">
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
