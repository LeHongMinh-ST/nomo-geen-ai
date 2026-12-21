<script lang="ts">
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import type { FarmProfilePlanBlock } from '#lib/kernel/api';
	import { productionProfileCopy } from '../constants';
	import { formatDateLabel, profilePlanTaskToTodayTask } from '../profile-model';
	import TodayTaskList from './TodayTaskList.svelte';

	interface Props {
		profilePlan: FarmProfilePlanBlock;
		unitNames?: Map<string, string>;
		highlightTaskId?: string | null;
	}

	let {
		profilePlan,
		unitNames = new Map<string, string>(),
		highlightTaskId = null,
	}: Props = $props();

	const copy = productionProfileCopy.plan;
	const activePlan = $derived(profilePlan.available ? profilePlan.activePlan : null);
	const tasks = $derived(
		profilePlan.available
			? profilePlan.tasks.map((task) =>
					profilePlanTaskToTodayTask(task, unitNames.get(task.unitId)),
				)
			: [],
	);
</script>

<section class="flex flex-col gap-3" aria-labelledby="farm-plan-heading">
	<div class="flex items-center gap-2.5">
		<span
			class="flex size-10 shrink-0 items-center justify-center rounded-icon-tile border border-divider bg-mint-50 text-green-700"
		>
			<Icon name="lich" size={21} strokeWidth={1.75} />
		</span>
		<h2 id="farm-plan-heading" class="type-section m-0 text-ink">
			{productionProfileCopy.sections.plan}
		</h2>
	</div>

	<div class="flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<p class="m-0 type-caption text-ink-2">{copy.sourceNote}</p>
		{#if !profilePlan.available}
			<InlineBanner tone="warn" description={copy.unavailable} />
		{:else}
			<h3 class="type-card-title m-0 text-ink">{copy.activeTitle}</h3>
			{#if !activePlan}
				<EmptyState title={copy.emptyTitle} description={copy.emptyDescription} />
			{:else}
				<article class="flex flex-col gap-1 rounded-block border border-line-soft bg-surface-tint p-3">
					<h4 class="m-0 text-15 font-semibold text-ink">
						{unitNames.get(activePlan.unitId) ?? activePlan.unitId}
					</h4>
					<span class="type-caption text-ink-2">
						{copy.startLabel}: {formatDateLabel(activePlan.startDate)} · {copy.taskCount(
							profilePlan.tasks.length,
						)}
					</span>
				</article>
			{/if}
		{/if}

		<TodayTaskList
			{tasks}
			title={copy.tasksTitle}
			{highlightTaskId}
			emptyTitle={copy.noTasksTitle}
			emptyDescription={copy.noTasksDescription}
		/>
	</div>
</section>
