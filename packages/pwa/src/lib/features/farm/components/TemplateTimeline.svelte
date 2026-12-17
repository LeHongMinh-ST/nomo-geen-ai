<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import SkeletonRow from '#lib/components/SkeletonRow.svelte';
	import { cn } from '#lib/utils/cn';
	import { farmCopy } from '../constants';
	import type { TemplateTask } from '../types';

	interface Props {
		tasks: TemplateTask[];
		title?: string;
		loading?: boolean;
		error?: string;
		onRetry?: () => void;
		onToggleTask?: (task: TemplateTask) => void;
		onCheckWithAi?: (task: TemplateTask) => void;
		disabled?: boolean;
		class?: string;
	}

	let {
		tasks,
		title,
		loading = false,
		error,
		onRetry,
		onToggleTask,
		onCheckWithAi,
		disabled = false,
		class: className = ''
	}: Props = $props();

	const copy = farmCopy.templates;
	const productionCopy = farmCopy.production;

	function dayLabel(task: TemplateTask): string | undefined {
		if (task.dayLabel) return task.dayLabel;
		if (task.dayOffset !== undefined) return productionCopy.afterPlanting(task.dayOffset);
		return undefined;
	}
</script>

<section class={cn('flex flex-col gap-3', className)}>
	{#if title}
		<h2 class="type-section m-0 text-ink">{title}</h2>
	{/if}

	{#if loading}
		<div class="flex flex-col gap-2.5">
			<SkeletonRow />
			<SkeletonRow />
			<p class="m-0 type-caption text-ink-2" role="status">{copy.loading}</p>
		</div>
	{:else if error}
		<InlineBanner
			tone="danger"
			title={copy.templateError}
			description={error}
			actionLabel={onRetry ? farmCopy.common.retry : undefined}
			onAction={onRetry}
		/>
	{:else if tasks.length === 0}
		<p class="m-0 rounded-block border border-card-border-soft bg-surface-tint p-3 type-body text-ink-2">
			{copy.emptyTimeline}
		</p>
	{:else}
		<ol class="m-0 flex list-none flex-col gap-3 p-0">
			{#each tasks as task, index (task.id)}
				{@const day = dayLabel(task)}
				<li class="grid grid-cols-[36px_minmax(0,1fr)] gap-3">
					<span class="flex flex-col items-center" aria-hidden="true">
						<span
							class={cn(
								'flex size-8 shrink-0 items-center justify-center rounded-pill border',
								task.done
									? 'border-green-action bg-green-action text-white'
									: 'border-handle bg-white text-ink-2'
							)}
						>
							<Icon name={task.done ? 'check' : 'clock'} size={16} strokeWidth={2} />
						</span>
						{#if index < tasks.length - 1}
							<span class="block w-[1.5px] min-h-3.5 flex-1 bg-line"></span>
						{/if}
					</span>
					<div class="flex flex-col gap-1 pb-1">
						<div class="flex flex-wrap items-center gap-1.5">
							{#if day}
								<span class="type-caption font-semibold text-green-700">{day}</span>
							{/if}
							{#if task.stage}
								<span class="rounded-pill border border-line-soft bg-mint-50 px-2 py-0.5 text-12 text-green-700">
									{task.stage}
								</span>
							{/if}
							{#if task.done}
								<Badge tone="safe" compact>{copy.taskDone}</Badge>
							{:else if task.skipped}
								<Badge tone="neutral" compact>{copy.taskSkipped}</Badge>
							{/if}
						</div>
						<span class="text-15 font-medium text-ink">{task.title}</span>
						{#if task.note}
							<span class="type-caption text-ink-2">{task.note}</span>
						{/if}
						<div class="mt-1 flex flex-wrap gap-2">
							{#if task.requiresAiCheck && !task.done}
								{#if onCheckWithAi}
									<Button
										variant="tonal-green"
										size="m"
										disabled={disabled}
										onclick={() => onCheckWithAi(task)}
									>
										<Icon name="sparkle" size={17} strokeWidth={1.75} />
										{copy.taskCheckWithAi}
									</Button>
								{/if}
							{:else if onToggleTask}
								<Button
									variant="tonal-green"
									size="m"
									disabled={disabled}
									aria-label={task.done ? copy.taskUndo(task.title) : copy.taskMarkDone(task.title)}
									onclick={() => onToggleTask(task)}
								>
									{task.done ? copy.taskUndoAction : copy.taskDoneAction}
								</Button>
							{/if}
						</div>
					</div>
				</li>
			{/each}
		</ol>
	{/if}
</section>
