<script lang="ts">
	import EmptyState from '#lib/components/EmptyState.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import type { FarmProfilePlanBlock } from '#lib/kernel/api';
	import { goto } from '$app/navigation';
	import { productionProfileCopy } from '../constants';
	import { formatDateLabel, profilePlanTaskToTodayTask } from '../profile-model';
	import type { TodayTask } from '../types';
	import ProfileContextNote from './ProfileContextNote.svelte';
	import ProfileSectionHeader from './ProfileSectionHeader.svelte';
	import TodayTaskList from './TodayTaskList.svelte';

	interface Props {
		profilePlan: FarmProfilePlanBlock;
		unitNames?: Map<string, string>;
		highlightTaskId?: string | null;
		number?: number;
		contextLabel?: string;
		onCompleteTask?: (task: TodayTask) => void;
		completing?: boolean;
	}

	let {
		profilePlan,
		unitNames = new Map<string, string>(),
		highlightTaskId = null,
		number = 3,
		contextLabel,
		onCompleteTask,
		completing = false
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
	const planStatusLabel = $derived(
		activePlan
			? (copy.statusLabels[activePlan.status as keyof typeof copy.statusLabels] ??
				activePlan.status)
			: '',
	);
	const planStatusActive = $derived(activePlan?.status === 'ACTIVE');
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
		{:else if !activePlan}
			<EmptyState title={copy.emptyTitle} description={copy.emptyDescription} />
		{:else}
			<div
				style="display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 13px; color: #5F6F66"
			>
				<span>{copy.activeTitle}</span>
				<span>{copy.taskCount(profilePlan.tasks.length)}</span>
			</div>
			<div
				style="display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 11px 0; border-bottom: 1px solid #EEF3EF; font-size: 15px"
			>
				<span style="display: flex; flex-direction: column; gap: 2px">
					<b style="font-weight: 500; color: #10261A">
						{unitNames.get(activePlan.unitId) ?? activePlan.unitId}
					</b>
					<span style="font-size: 13px; color: #5F6F66">
						{copy.startLabel}: {formatDateLabel(activePlan.startDate)}
					</span>
				</span>
				<span
					style="height: 26px; padding: 0 10px; border-radius: 999px; background: {planStatusActive
						? '#E4F5E8'
						: '#F1F5F2'}; color: {planStatusActive
						? '#1B7A34'
						: '#5F6F66'}; font-size: 13px; font-weight: 600; display: flex; align-items: center; flex-shrink: 0"
				>
					{planStatusLabel}
				</span>
			</div>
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
			{tasks}
			title=""
			subtitle=""
			{highlightTaskId}
			onToggleDone={onCompleteTask}
			disabled={completing}
			emptyTitle={copy.noTasksTitle}
			emptyDescription={copy.noTasksDescription}
		/>
		<ProfileContextNote label={contextLabel} />
	</div>
</section>
