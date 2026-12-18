<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import {
		BottomSheet,
		Button,
		ButtonLink,
		DateTimePicker,
		EmptyState,
		ErrorState,
		InlineBanner,
		SectionHeader,
		SkeletonRow,
		TextAreaField,
	} from '#lib/components';
	import { type TodayTask, TodayTaskList } from '#lib/features/farm';
	import { api, apiErrorMessage } from '#lib/kernel/api';
	import { homeCopy, homeRoutes } from '../constants';
	import {
		type CareTaskView,
		careStatusLabel,
		careTodayViewModel,
		formatCareDate,
	} from '../model';
	import { careTodayQueryOptions } from '../queries';

	interface Props {
		householdId: string | null;
		onNotify?: (message: string) => void;
	}

	type CareAction = 'complete' | 'skip' | 'reschedule';

	let { householdId, onNotify }: Props = $props();

	const careQuery = createQuery(() => careTodayQueryOptions(householdId));
	const view = $derived(careQuery.data ? careTodayViewModel(careQuery.data) : null);
	const visibleGroups = $derived(view ? view.groups.filter((group) => group.tasks.length > 0) : []);

	let detailOpen = $state(false);
	let selectedTask = $state<CareTaskView | null>(null);
	let idempotencyKey = $state('');
	let skipReason = $state('');
	let rescheduleValue = $state('');
	let pendingAction = $state<CareAction | null>(null);
	let failedAction = $state<CareAction | null>(null);
	let actionError = $state('');
	let offline = $state(false);

	$effect(() => {
		if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
		const syncOnline = () => {
			offline = !navigator.onLine;
		};
		syncOnline();
		window.addEventListener('online', syncOnline);
		window.addEventListener('offline', syncOnline);
		return () => {
			window.removeEventListener('online', syncOnline);
			window.removeEventListener('offline', syncOnline);
		};
	});

	function newIdempotencyKey(taskId: string): string {
		const random =
			typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
				? crypto.randomUUID()
				: Math.random().toString(36).slice(2);
		return `care-complete-${taskId.slice(0, 8)}-${random}`;
	}

	function openTask(task: TodayTask): void {
		const match = view?.tasksById[task.id];
		if (!match) return;
		selectedTask = match;
		idempotencyKey = newIdempotencyKey(match.id);
		skipReason = '';
		rescheduleValue = `${match.dueDate}T${match.dueTime ?? '07:00'}`;
		actionError = '';
		failedAction = null;
		detailOpen = true;
	}

	function canUseApi(): boolean {
		return !offline && (typeof navigator === 'undefined' || navigator.onLine);
	}

	function blockedOffline(action: CareAction): boolean {
		if (canUseApi()) return false;
		actionError = homeCopy.careOffline;
		failedAction = action;
		return true;
	}

	async function completeSelected(): Promise<void> {
		const task = selectedTask;
		if (!task || pendingAction) return;
		if (task.safetyRequired || !task.actions.canComplete) {
			actionError = homeCopy.careSafetyDescription;
			failedAction = null;
			return;
		}
		if (blockedOffline('complete')) return;
		pendingAction = 'complete';
		actionError = '';
		failedAction = null;
		try {
			await api.completeCareTask(task.id, { idempotencyKey });
			await careQuery.refetch();
			detailOpen = false;
			selectedTask = null;
			onNotify?.(homeCopy.careToastComplete(task.title));
		} catch (error) {
			actionError = apiErrorMessage(error);
			failedAction = 'complete';
		} finally {
			pendingAction = null;
		}
	}

	async function skipSelected(): Promise<void> {
		const task = selectedTask;
		if (!task || pendingAction) return;
		if (blockedOffline('skip')) return;
		pendingAction = 'skip';
		actionError = '';
		failedAction = null;
		try {
			const reason = skipReason.trim();
			await api.skipCareTask(task.id, reason ? { reason } : {});
			await careQuery.refetch();
			detailOpen = false;
			selectedTask = null;
			onNotify?.(homeCopy.careToastSkip(task.title));
		} catch (error) {
			actionError = apiErrorMessage(error);
			failedAction = 'skip';
		} finally {
			pendingAction = null;
		}
	}

	async function rescheduleSelected(): Promise<void> {
		const task = selectedTask;
		if (!task || pendingAction) return;
		const datePart = rescheduleValue.slice(0, 10);
		const timePart = rescheduleValue.includes('T') ? rescheduleValue.slice(11, 16) : '';
		if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
			actionError = homeCopy.careRescheduleInvalid;
			failedAction = null;
			return;
		}
		if (timePart && !/^([01]\d|2[0-3]):[0-5]\d$/.test(timePart)) {
			actionError = homeCopy.careRescheduleInvalid;
			failedAction = null;
			return;
		}
		if (blockedOffline('reschedule')) return;
		pendingAction = 'reschedule';
		actionError = '';
		failedAction = null;
		try {
			await api.rescheduleCareTask(task.id, {
				dueDate: datePart,
				dueTime: timePart || null,
				expectedVersion: task.version,
			});
			await careQuery.refetch();
			detailOpen = false;
			selectedTask = null;
			onNotify?.(homeCopy.careToastReschedule(task.title));
		} catch (error) {
			actionError = apiErrorMessage(error);
			failedAction = 'reschedule';
		} finally {
			pendingAction = null;
		}
	}

	function retryAction(): void {
		if (failedAction === 'complete') void completeSelected();
		else if (failedAction === 'skip') void skipSelected();
		else if (failedAction === 'reschedule') void rescheduleSelected();
	}

	const detailTimeLabel = $derived.by(() => {
		if (!selectedTask) return '';
		const date = formatCareDate(selectedTask.dueDate);
		return selectedTask.dueTime ? `${date} · ${selectedTask.dueTime}` : date;
	});
	const detailTargetLabel = $derived(selectedTask?.targetName ?? '—');
	const detailStatusLabel = $derived(careStatusLabel(selectedTask?.status ?? 'pending'));
	const isClosedTask = $derived(
		selectedTask?.status === 'done' || selectedTask?.status === 'skipped',
	);
</script>

<section aria-label={homeCopy.careTitle} class="flex flex-col gap-3 px-5 pt-[22px]">
	<SectionHeader title={homeCopy.careTitle} />

	{#if offline}
		<InlineBanner tone="warn" description={homeCopy.careOffline} />
	{/if}

	{#if careQuery.isPending}
		<div
			role="status"
			aria-label={homeCopy.careLoading}
			class="flex flex-col gap-2.5 rounded-card border-[1.5px] border-card-border bg-white p-4"
		>
			<SkeletonRow />
			<SkeletonRow />
			<p class="m-0 type-caption text-ink-2">{homeCopy.careLoading}</p>
		</div>
	{:else if careQuery.isError}
		<ErrorState
			title={homeCopy.careErrorTitle}
			description={apiErrorMessage(careQuery.error)}
			actionLabel={homeCopy.retryLabel}
			onAction={() => void careQuery.refetch()}
		/>
	{:else if view && view.total === 0}
		<EmptyState title={homeCopy.careEmptyTitle} description={homeCopy.careEmptyDescription} />
	{:else if view}
		{#each visibleGroups as group (group.key)}
			<TodayTaskList
				tasks={group.tasks}
				title={group.title}
				subtitle={homeCopy.careCount(group.tasks.length)}
				onToggleDone={openTask}
				onCheckWithAi={openTask}
				onOpen={openTask}
			/>
		{/each}
	{/if}
</section>

<BottomSheet
	bind:open={detailOpen}
	title={selectedTask?.title ?? homeCopy.careDetailTitle}
	class="max-h-[86dvh] overflow-y-auto"
>
	{#if selectedTask}
		<div class="flex flex-col gap-3 pb-2">
			<dl class="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-15">
				<dt class="text-ink-2">{homeCopy.careDetailTimeLabel}</dt>
				<dd class="m-0 font-medium text-ink">{detailTimeLabel}</dd>
				<dt class="text-ink-2">{homeCopy.careDetailTargetLabel}</dt>
				<dd class="m-0 font-medium text-ink">{detailTargetLabel}</dd>
				<dt class="text-ink-2">{homeCopy.careDetailStatusLabel}</dt>
				<dd class="m-0 font-medium text-ink">{detailStatusLabel}</dd>
			</dl>

			{#if selectedTask.instructions}
				<div class="flex flex-col gap-1 rounded-card bg-surface-tint p-3">
					<span class="type-caption font-medium text-ink-2">
						{homeCopy.careDetailInstructionsLabel}
					</span>
					<p class="m-0 text-15 text-ink">{selectedTask.instructions}</p>
				</div>
			{/if}

			{#if selectedTask.safetyRequired}
				<InlineBanner
					tone="danger"
					title={homeCopy.careSafetyTitle}
					description={homeCopy.careSafetyDescription}
				>
					<ButtonLink
						href={homeRoutes.ai}
						variant="tonal-green"
						size="m"
						class="mt-1 self-start no-underline"
					>
						{homeCopy.careSafetyCta}
					</ButtonLink>
				</InlineBanner>
			{/if}

			{#if offline}
				<InlineBanner tone="warn" description={homeCopy.careOffline} />
			{/if}

			{#if actionError}
				<InlineBanner
					tone="danger"
					title={homeCopy.careActionErrorTitle}
					description={actionError}
					actionLabel={failedAction ? homeCopy.careActionRetry : undefined}
					onAction={retryAction}
				/>
			{/if}

			{#if !isClosedTask}
				{#if !selectedTask.safetyRequired && selectedTask.actions.canComplete}
					<Button
						variant="primary"
						size="l"
						full
						loading={pendingAction === 'complete'}
						disabled={offline || pendingAction !== null}
						onclick={() => void completeSelected()}
					>
						{homeCopy.careCompleteCta}
					</Button>
				{/if}

				{#if selectedTask.actions.canSkip}
					<div class="flex flex-col gap-2 border-t border-line-soft pt-3">
						<TextAreaField
							label={homeCopy.careSkipReasonLabel}
							placeholder={homeCopy.careSkipReasonPlaceholder}
							bind:value={skipReason}
							disabled={offline || pendingAction !== null}
							textareaClass="min-h-20"
						/>
						<Button
							variant="tonal-blue"
							size="m"
							full
							loading={pendingAction === 'skip'}
							disabled={offline || pendingAction !== null}
							onclick={() => void skipSelected()}
						>
							{homeCopy.careSkipCta}
						</Button>
					</div>
				{/if}

				{#if selectedTask.actions.canReschedule}
					<div class="flex flex-col gap-2 border-t border-line-soft pt-3">
						<DateTimePicker
							label={homeCopy.careRescheduleLabel}
							mode="datetime"
							hint={homeCopy.careRescheduleHint}
							bind:value={rescheduleValue}
							disabled={offline || pendingAction !== null}
						/>
						<Button
							variant="tonal-green"
							size="m"
							full
							loading={pendingAction === 'reschedule'}
							disabled={offline || pendingAction !== null}
							onclick={() => void rescheduleSelected()}
						>
							{homeCopy.careRescheduleCta}
						</Button>
					</div>
				{/if}
			{/if}
		</div>
	{/if}
</BottomSheet>
