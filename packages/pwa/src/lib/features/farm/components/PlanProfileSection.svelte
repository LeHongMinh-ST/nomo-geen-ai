<script lang="ts">
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import type {
		CarePlansResponse,
		CarePlanView,
		CareTodayResponse,
		FarmProfilePlanBlock,
	} from '#lib/kernel/api';
	import { farmCopy, productionProfileCopy } from '../constants';
	import { careTaskToTodayTask, formatDateLabel } from '../profile-model';
	import TodayTaskList from './TodayTaskList.svelte';

	interface Props {
		profilePlan: FarmProfilePlanBlock;
		plans?: CarePlansResponse;
		today?: CareTodayResponse;
		plansLoading?: boolean;
		plansError?: string;
		todayLoading?: boolean;
		todayError?: string;
		unitNames?: Map<string, string>;
		onRetryPlans?: () => void;
		onRetryToday?: () => void;
	}

	let {
		profilePlan,
		plans,
		today,
		plansLoading = false,
		plansError,
		todayLoading = false,
		todayError,
		unitNames = new Map<string, string>(),
		onRetryPlans,
		onRetryToday,
	}: Props = $props();

	const copy = productionProfileCopy.plan;

	const activePlans = $derived<CarePlanView[]>(
		(plans?.items ?? []).filter((plan) => plan.status === 'ACTIVE'),
	);
	// TodayTaskList expects TodayTask[]; keep read-only (no callbacks) on profile screen.
	const tasks = $derived(
		[
			...(today?.overdue ?? []),
			...(today?.today ?? []),
			...(today?.tomorrow ?? []),
		].map((task) => careTaskToTodayTask(task)),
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
		{#if profilePlan.available && profilePlan.items.length > 0}
			<p class="m-0 type-caption font-medium text-green-700">
				Hồ sơ có {profilePlan.items.length} mục kế hoạch.
			</p>
		{/if}

		<h3 class="type-card-title m-0 text-ink">{copy.activeTitle}</h3>
		{#if plansLoading}
			<div class="flex flex-col gap-2" role="status">
				<Skeleton class="h-16 w-full rounded-block" />
				<Skeleton class="h-16 w-full rounded-block" />
				<p class="m-0 type-caption text-ink-2">{productionProfileCopy.loading}</p>
			</div>
		{:else if plansError}
			<InlineBanner
				tone="danger"
				title={copy.errorTitle}
				description={plansError}
				actionLabel={onRetryPlans ? farmCopy.common.retry : undefined}
				onAction={onRetryPlans}
			/>
		{:else if activePlans.length === 0}
			<EmptyState title={copy.emptyTitle} description={copy.emptyDescription} />
		{:else}
			<div class="flex flex-col gap-2">
				{#each activePlans as plan (plan.id)}
					<article class="flex flex-col gap-1 rounded-block border border-line-soft bg-surface-tint p-3">
						<h4 class="m-0 text-15 font-semibold text-ink">
							{unitNames.get(plan.unitId) ?? plan.unitId}
						</h4>
						<span class="type-caption text-ink-2">
							{copy.startLabel}: {formatDateLabel(plan.startDate)} · {copy.taskCount(plan.tasks.length)}
						</span>
					</article>
				{/each}
			</div>
		{/if}

		<TodayTaskList
			tasks={tasks}
			title={copy.tasksTitle}
			loading={todayLoading}
			error={todayError}
			onRetry={onRetryToday}
			emptyTitle={copy.noTasksTitle}
			emptyDescription={copy.noTasksDescription}
		/>
	</div>
</section>
