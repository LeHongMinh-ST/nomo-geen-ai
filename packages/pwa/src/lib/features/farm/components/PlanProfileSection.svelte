<script lang="ts">
	import EmptyState from '#lib/components/EmptyState.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import type { FarmProfilePlanBlock, FarmUnitGrowth } from '#lib/kernel/api';
	import { goto } from '$app/navigation';
	import { productionProfileCopy } from '../constants';
	import { formatDateLabel, profilePlanTaskToTodayTask } from '../profile-model';
	import type { TodayTask } from '../types';
	import ProfileContextNote from './ProfileContextNote.svelte';
	import ProfileSectionHeader from './ProfileSectionHeader.svelte';
	import TodayTaskList from './TodayTaskList.svelte';
	import UnitGrowthList from './UnitGrowthList.svelte';

	interface Props {
		profilePlan: FarmProfilePlanBlock;
		growth?: FarmUnitGrowth[];
		unitNames?: Map<string, string>;
		highlightTaskId?: string | null;
		number?: number;
		contextLabel?: string;
		onCompleteTask?: (task: TodayTask) => void;
		completing?: boolean;
	}

	let {
		profilePlan,
		growth = [],
		unitNames = new Map<string, string>(),
		highlightTaskId = null,
		number = 3,
		contextLabel,
		onCompleteTask,
		completing = false
	}: Props = $props();

	const copy = productionProfileCopy.plan;
	const firstTasks = 8;
	// Profiles cached offline by older versions only have one plan.
	const activePlans = $derived(
		profilePlan.activePlans ?? (profilePlan.activePlan ? [profilePlan.activePlan] : []),
	);
	const tasks = $derived(
		profilePlan.available
			? profilePlan.tasks.map((task) =>
					profilePlanTaskToTodayTask(task, unitNames.get(task.unitId)),
				)
			: [],
	);
	let showAllTasks = $state(false);
	// A linked reminder must be on the page even when it is far down the list.
	const showAll = $derived(
		showAllTasks || tasks.findIndex((task) => task.id === highlightTaskId) >= firstTasks,
	);
	const visibleTasks = $derived(showAll ? tasks : tasks.slice(0, firstTasks));
	const cardStyle =
		'margin: 14px 16px 0; padding: 16px; background: #FFFFFF; border-radius: 22px; box-shadow: 0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07)';
</script>

<section
	aria-labelledby="farm-plan-heading"
	style={cardStyle}
>
	<ProfileSectionHeader
		id="farm-plan-heading"
		{number}
		title={productionProfileCopy.sections.plan}
	/>

	<div style="margin-top: 8px">
		{#if !profilePlan.available}
			<InlineBanner tone="warn" description={copy.unavailable} />
		{:else}
			{#if activePlans.length > 0}
				<div
					style="display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 13px; color: #5F6F66"
				>
					<span><span>{copy.activeTitle}</span> ({activePlans.length})</span>
					<span>{copy.taskCount(profilePlan.tasks.length)}</span>
				</div>
			{:else}
				<EmptyState title={copy.emptyTitle} description={copy.emptyDescription} />
			{/if}
			{#if growth.length > 0}
				<UnitGrowthList
					units={growth}
					onMakePlan={(unit) =>
						void goto(
							`/voice?q=${encodeURIComponent(productionProfileCopy.growth.makePlanPrompt(unit.speciesLabel, unit.siteName))}&unitId=${encodeURIComponent(unit.unitId)}`
						)}
				/>
			{:else}
				{#each activePlans as plan (plan.id)}
					<p style="margin: 8px 0 0; font-size: 15px; color: #10261A">
						{unitNames.get(plan.unitId) ?? ''} · {copy.startLabel}: {formatDateLabel(plan.startDate)}
					</p>
				{/each}
			{/if}
		{/if}
		<ProfileContextNote label={contextLabel} />
	</div>
</section>

<section
	aria-labelledby="farm-reminders-heading"
	style={cardStyle}
>
	<ProfileSectionHeader
		id="farm-reminders-heading"
		number={number + 1}
		title={productionProfileCopy.sections.reminders}
	>
		<button
			type="button"
			class="ng-btn"
			aria-label="Sửa lịch nhắc chăm sóc"
			onclick={() => void goto(`/voice?q=${encodeURIComponent(productionProfileCopy.plan.reschedulePrompt)}`)}
			style="height: 36px; padding: 0 12px; border-radius: 999px; background: #F3FAF4; color: #1B7A34; font-size: 14px; font-weight: 500; display: flex; align-items: center; gap: 4px; box-sizing: border-box;"
		>
			<svg
				aria-hidden="true"
				width="15"
				height="15"
				viewBox="0 0 24 24"
				fill="none"
				stroke="#1B7A34"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
			>
				<path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z M19 11a7 7 0 0 1-14 0 M12 18v3" />
			</svg>Sửa
		</button>
	</ProfileSectionHeader>

	<div style="margin-top: 8px">
		<TodayTaskList
			tasks={visibleTasks}
			title=""
			subtitle=""
			{highlightTaskId}
			onToggleDone={onCompleteTask}
			disabled={completing}
			emptyTitle={copy.noTasksTitle}
			emptyDescription={copy.noTasksDescription}
		/>
		{#if tasks.length > visibleTasks.length}
			<button
				type="button"
				class="ng-btn"
				onclick={() => (showAllTasks = true)}
				style="width: 100%; min-height: 44px; margin-top: 8px; border-radius: 999px; background: #F3FAF4; color: #1B7A34; font-size: 14px; font-weight: 500"
			>
				{copy.showAll(tasks.length - visibleTasks.length)}
			</button>
		{/if}
		<ProfileContextNote label={contextLabel} />
	</div>
</section>
