<script lang="ts">
	import EmptyState from '#lib/components/EmptyState.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import SkeletonRow from '#lib/components/SkeletonRow.svelte';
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

<section class={className} style="display: flex; flex-direction: column; gap: 8px">
	{#if title || subtitle}
		<header style="display: flex; flex-direction: column; gap: 2px">
			{#if title}
				<h2 style="margin: 0; font-size: 19px; line-height: 26px; font-weight: 600; color: #10261A">{title}</h2>
			{/if}
			{#if subtitle}
				<p style="margin: 0; font-size: 13px; color: #5F6F66">{subtitle}</p>
			{/if}
		</header>
	{/if}

	{#if offline}
		<InlineBanner tone="warn" description={farmCopy.common.offline} />
	{/if}

	{#if loading}
		<div style="display: flex; flex-direction: column; gap: 10px">
			<SkeletonRow />
			<SkeletonRow />
			<p style="margin: 0; font-size: 13px; color: #5F6F66" role="status">{copy.loading}</p>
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
		<ul bind:this={listElement} style="margin: 0; display: flex; list-style: none; flex-direction: column; padding: 0">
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
				class="ng-btn"
				style="display: inline-flex; min-height: 44px; align-items: center; align-self: flex-start; gap: 6px; background: transparent; font-size: 15px; font-weight: 500; color: #1B7A34"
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
