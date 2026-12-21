<script lang="ts">
	import { createQuery, useQueryClient } from '@tanstack/svelte-query';
	import { onMount } from 'svelte';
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
	import type { OutboxItem, OutboxService } from '#lib/offline';
	import type { CareTaskPayload } from '#lib/offline/outbox-payloads';
	import { offlineCacheKey, offlineCacheStatus } from '#lib/query/offline-cache.svelte';
	import OfflineDataBanner from '#lib/query/offline-data-banner.svelte';
	import { resolve } from '$app/paths';
	import { homeCopy, homeRoutes } from '../constants';
	import {
		type CareTaskView,
		careStatusLabel,
		careTodayViewModel,
		formatCareDate,
	} from '../model';
	import { careTodayQueryOptions, homeQueryKeys } from '../queries';

	interface Props {
		householdId: string | null;
		taskId?: string | null;
		onNotify?: (message: string) => void;
	}

	type CareAction = 'complete' | 'skip' | 'reschedule';

	function isCareTaskPayload(payload: unknown): payload is CareTaskPayload {
		return (
			typeof payload === 'object' &&
			payload !== null &&
			(payload as { kind?: unknown }).kind === 'care_task'
		);
	}

	let outboxPromise: Promise<OutboxService> | null = null;

	function loadAppOutbox(): Promise<OutboxService> {
		// Keep the shared outbox chunk out of the Home first-load bundle; the app shell loads it too.
		if (!outboxPromise) {
			outboxPromise = import('#lib/offline').then((module) => module.appOutbox);
		}
		return outboxPromise;
	}

	let { householdId, taskId = null, onNotify }: Props = $props();

	const queryClient = useQueryClient();
	const careQuery = createQuery(() => careTodayQueryOptions(householdId));
	const view = $derived(careQuery.data ? careTodayViewModel(careQuery.data) : null);
	const visibleGroups = $derived(view ? view.groups.filter((group) => group.tasks.length > 0) : []);
	const careCacheKey = $derived(offlineCacheKey(householdId, 'careToday'));
	const careCache = $derived(offlineCacheStatus(careCacheKey));

	let detailOpen = $state(false);
	let selectedTask = $state<CareTaskView | null>(null);
	let idempotencyKey = $state('');
	let skipReason = $state('');
	let rescheduleValue = $state('');
	let pendingAction = $state<CareAction | null>(null);
	let failedAction = $state<CareAction | null>(null);
	let actionError = $state('');
	let offline = $state(false);
	let queueItems = $state<OutboxItem[]>([]);

	const careQueueItems = $derived(queueItems.filter((item) => isCareTaskPayload(item.payload)));
	const activeQueuedCare = $derived(
		careQueueItems.filter((item) => item.status === 'pending' || item.status === 'sending'),
	);
	const queuedTaskIds = $derived(
		new Set(
			careQueueItems
				.map((item) => (isCareTaskPayload(item.payload) ? item.payload.taskId : ''))
				.filter(Boolean),
		),
	);
	const selectedTaskQueued = $derived(
		selectedTask ? queuedTaskIds.has(selectedTask.id) : false,
	);

	let hadActiveCareQueue = $state(false);
	let openedDeepLinkTaskId = $state<string | null>(null);

	$effect(() => {
		if (activeQueuedCare.length > 0) {
			hadActiveCareQueue = true;
			return;
		}
		if (!hadActiveCareQueue) return;
		hadActiveCareQueue = false;
		void careQuery.refetch();
	});

	onMount(() => {
		let disposed = false;
		let unsubscribe: (() => void) | undefined;
		const syncOnline = () => {
			offline = typeof navigator !== 'undefined' && navigator.onLine === false;
		};
		syncOnline();
		window.addEventListener('online', syncOnline);
		window.addEventListener('offline', syncOnline);

		void loadAppOutbox().then((outbox) => {
			if (disposed) return;
			unsubscribe = outbox.subscribe((event) => {
				if (event.type === 'changed') queueItems = event.items;
				else queueItems = outbox.items;
			});
			queueItems = outbox.items;
			void outbox.ready().then(() => {
				if (!disposed) queueItems = outbox.items;
			});
		});
		return () => {
			disposed = true;
			window.removeEventListener('online', syncOnline);
			window.removeEventListener('offline', syncOnline);
			unsubscribe?.();
		};
	});

	function buildIdempotencyKey(
		action: CareAction,
		task: CareTaskView,
		extras: { datePart?: string; timePart?: string } = {},
	): string {
		const base = `care-${action}-${task.id}-v${task.version}`;
		if (action === 'reschedule') {
			return `${base}-${extras.datePart ?? ''}-${extras.timePart || 'none'}`;
		}
		return base;
	}

	function openTask(task: TodayTask): void {
		const match = view?.tasksById[task.id];
		if (!match) return;
		selectedTask = match;
		idempotencyKey = buildIdempotencyKey('complete', match);
		skipReason = '';
		rescheduleValue = `${match.dueDate}T${match.dueTime ?? '07:00'}`;
		actionError = '';
		failedAction = null;
		detailOpen = true;
	}

	$effect(() => {
		const id = taskId?.trim();
		if (!id || openedDeepLinkTaskId === id) return;
		const match = view?.tasksById[id];
		if (!match) return;
		openedDeepLinkTaskId = id;
		openTask(match);
	});

	const missingDeepLinkTask = $derived.by(() => {
		const id = taskId?.trim();
		if (!id || !careQuery.isSuccess || !view) return false;
		return !view.tasksById[id];
	});

	function canUseApi(): boolean {
		return !offline && (typeof navigator === 'undefined' || navigator.onLine);
	}

	async function queueCareAction(
		action: CareAction,
		task: CareTaskView,
		extras: Omit<Partial<CareTaskPayload>, 'kind' | 'action' | 'taskId' | 'taskTitle'> = {},
	): Promise<void> {
		const key = buildIdempotencyKey(action, task, {
			datePart: extras.dueDate,
			timePart: extras.dueTime ?? undefined,
		});
		const payload: CareTaskPayload = {
			kind: 'care_task',
			action,
			taskId: task.id,
			taskTitle: task.title,
			...extras,
		};
		const outbox = await loadAppOutbox();
		await outbox.enqueue({
			clientTurnId: key,
			idempotencyKey: key,
			modality: 'care',
			payload,
		});
	}

	function queueEntryTitle(payload: CareTaskPayload): string {
		if (payload.action === 'complete') return homeCopy.careQueueItemComplete(payload.taskTitle);
		if (payload.action === 'skip') return homeCopy.careQueueItemSkip(payload.taskTitle);
		const dateLabel = payload.dueDate ? formatCareDate(payload.dueDate) : '';
		return homeCopy.careQueueItemReschedule(
			payload.taskTitle,
			dateLabel,
			payload.dueTime ?? null,
		);
	}

	function queueEntryStatus(item: OutboxItem): string {
		if (item.status === 'sending') return homeCopy.careQueueSending;
		if (item.status === 'failed') return homeCopy.careQueueFailed;
		return homeCopy.careQueuePending;
	}

	async function completeSelected(): Promise<void> {
		const task = selectedTask;
		if (!task || pendingAction) return;
		if (task.safetyRequired || !task.actions.canComplete) {
			actionError = homeCopy.careSafetyDescription;
			failedAction = null;
			return;
		}
		pendingAction = 'complete';
		actionError = '';
		failedAction = null;
		try {
			if (!canUseApi()) {
				await queueCareAction('complete', task);
				detailOpen = false;
				selectedTask = null;
				onNotify?.(homeCopy.careQueuedToastComplete(task.title));
				return;
			}
			await api.completeCareTask(task.id, { idempotencyKey });
			await queryClient.invalidateQueries({ queryKey: homeQueryKeys.careToday(householdId) });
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
		const reason = skipReason.trim();
		pendingAction = 'skip';
		actionError = '';
		failedAction = null;
		try {
			if (!canUseApi()) {
				await queueCareAction('skip', task, reason ? { reason } : {});
				detailOpen = false;
				selectedTask = null;
				onNotify?.(homeCopy.careQueuedToastSkip(task.title));
				return;
			}
			await api.skipCareTask(task.id, {
				...(reason ? { reason } : {}),
				idempotencyKey: buildIdempotencyKey('skip', task),
			});
			await queryClient.invalidateQueries({ queryKey: homeQueryKeys.careToday(householdId) });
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
		pendingAction = 'reschedule';
		actionError = '';
		failedAction = null;
		try {
			if (!canUseApi()) {
				await queueCareAction('reschedule', task, {
					dueDate: datePart,
					dueTime: timePart || null,
					expectedVersion: task.version,
				});
				detailOpen = false;
				selectedTask = null;
				onNotify?.(homeCopy.careQueuedToastReschedule(task.title));
				return;
			}
			await api.rescheduleCareTask(task.id, {
				dueDate: datePart,
				dueTime: timePart || null,
				expectedVersion: task.version,
				idempotencyKey: buildIdempotencyKey('reschedule', task, { datePart, timePart }),
			});
			await queryClient.invalidateQueries({ queryKey: homeQueryKeys.careToday(householdId) });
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

	{#if careCache?.fromCache}
		<OfflineDataBanner
			label={homeCopy.offlineCacheLabels.care}
			updatedAt={careCache.updatedAt}
		/>
	{/if}

	{#if missingDeepLinkTask}
		<InlineBanner
			tone="warn"
			title={homeCopy.careTaskNotFoundTitle}
			description={homeCopy.careTaskNotFoundDescription}
		/>
	{/if}

	{#if offline}
		<InlineBanner tone="warn" description={homeCopy.careOffline} />
	{/if}

	{#if careQueueItems.length > 0}
		<div class="flex flex-col gap-2" role="status" aria-label={homeCopy.careQueueTitle}>
			<p class="m-0 text-14 font-medium text-ink">{homeCopy.careQueueTitle}</p>
			<ul class="m-0 flex list-none flex-col gap-1.5 p-0">
				{#each careQueueItems as item (item.id ?? item.idempotencyKey)}
					{@const payload = item.payload as CareTaskPayload}
					<li
						class="flex flex-col gap-0.5 rounded-block border border-card-border-soft bg-surface-tint p-2.5"
					>
						<span class="text-14 font-medium text-ink">{queueEntryTitle(payload)}</span>
						<span class="type-caption text-ink-2">{queueEntryStatus(item)}</span>
						{#if item.status === 'failed' && item.lastError}
							<span class="type-caption text-red-ink">{item.lastError}</span>
						{/if}
					</li>
				{/each}
			</ul>
		</div>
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
						href={resolve(homeRoutes.voice)}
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

			{#if selectedTaskQueued}
				<InlineBanner tone="info" description={homeCopy.careQueueItemNote} />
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

			{#if !isClosedTask && !selectedTaskQueued}
				{#if !selectedTask.safetyRequired && selectedTask.actions.canComplete}
					<Button
						variant="primary"
						size="l"
						full
						loading={pendingAction === 'complete'}
						disabled={pendingAction !== null}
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
							disabled={pendingAction !== null}
							textareaClass="min-h-20"
						/>
						<Button
							variant="tonal-blue"
							size="m"
							full
							loading={pendingAction === 'skip'}
							disabled={pendingAction !== null}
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
							disabled={pendingAction !== null}
						/>
						<Button
							variant="tonal-green"
							size="m"
							full
							loading={pendingAction === 'reschedule'}
							disabled={pendingAction !== null}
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
