<script lang="ts">
	import EmptyState from '#lib/components/EmptyState.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import SkeletonRow from '#lib/components/SkeletonRow.svelte';
	import { cn } from '#lib/utils/cn';
	import { farmCopy } from '../constants';
	import type { TodayTask } from '../types';
	import TaskItem from './TaskItem.svelte';

	interface Props {
		tasks: TodayTask[];
		title?: string;
		subtitle?: string;
		loading?: boolean;
		error?: string;
		onRetry?: () => void;
		offline?: boolean;
		emptyTitle?: string;
		emptyDescription?: string;
		onAddTask?: () => void;
		onToggleDone?: (task: TodayTask) => void;
		onCheckWithAi?: (task: TodayTask) => void;
		onOpen?: (task: TodayTask) => void;
		onSkip?: (task: TodayTask) => void;
		disabled?: boolean;
		highlightTaskId?: string | null;
		class?: string;
	}

	let {
		tasks,
		title = farmCopy.tasks.title,
		subtitle = farmCopy.tasks.subtitle,
		loading = false,
		error,
		onRetry,
		offline = false,
		emptyTitle = farmCopy.tasks.emptyTitle,
		emptyDescription = farmCopy.tasks.emptyDescription,
		onAddTask,
		onToggleDone,
		onCheckWithAi,
		onOpen,
		onSkip,
		disabled = false,
		highlightTaskId = null,
		class: className = ''
	}: Props = $props();

	const copy = farmCopy.tasks;
	let listElement = $state<HTMLUListElement | undefined>();

	$effect(() => {
		if (!highlightTaskId || !listElement) return;
		const target = listElement.querySelector('[data-highlighted="true"]');
		if (target && typeof target.scrollIntoView === 'function') {
			target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
		}
	});
</script>

<section class={cn('flex flex-col gap-3', className)}>
	<header class="flex flex-col gap-1">
		<h2 class="type-section m-0 text-ink">{title}</h2>
		{#if subtitle}
			<p class="m-0 type-caption text-ink-2">{subtitle}</p>
		{/if}
	</header>

	{#if offline}
		<InlineBanner tone="warn" description={farmCopy.common.offline} />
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
			title={copy.errorTitle}
			description={error || copy.errorDetail}
			actionLabel={onRetry ? farmCopy.common.retry : undefined}
			onAction={onRetry}
		/>
	{:else if tasks.length === 0}
		<EmptyState
			title={emptyTitle}
			description={emptyDescription}
			actionLabel={onAddTask ? copy.addTask : undefined}
			onAction={onAddTask}
		/>
	{:else}
		<ul bind:this={listElement} class="m-0 flex list-none flex-col gap-2.5 p-0">
			{#each tasks as task (task.id)}
				<li>
					<TaskItem
						{task}
						{disabled}
						{onToggleDone}
						{onCheckWithAi}
						{onOpen}
						{onSkip}
						highlighted={highlightTaskId === task.id}
					/>
				</li>
			{/each}
		</ul>
		{#if onAddTask}
			<button
				type="button"
				class="inline-flex min-h-11 items-center gap-1.5 self-start bg-transparent type-button-m text-green-700"
				{disabled}
				onclick={onAddTask}
			>
				<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
					<path d="M5 12h14M12 5v14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
				</svg>
				{copy.addTask}
			</button>
		{/if}
	{/if}
</section>
