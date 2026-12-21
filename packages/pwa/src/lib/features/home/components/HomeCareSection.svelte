<script lang="ts">
	import { createQuery, useQueryClient } from '@tanstack/svelte-query';
	import { onMount } from 'svelte';
	import {
		BottomSheet,
		Button,
		DateTimePicker,
		EmptyState,
		InlineBanner,
		SelectCombobox,
		type SelectOption,
		Skeleton,
		TextField,
		Toast,
	} from '#lib/components';
	import { api, apiErrorMessage, type CareTaskApiItem } from '#lib/kernel/api';
	import { isNavigatorOnline, isNetworkError } from '#lib/offline';
	import { page } from '$app/state';
	import { homeCopy } from '../constants';
	import {
		type CareTaskView,
		careStatusLabel,
		careTaskViewModel,
		careTodayViewModel,
	} from '../model';
	import { careTodayQueryOptions, homeQueryKeys } from '../queries';

	interface Props {
		householdId: string | null;
	}

	let { householdId }: Props = $props();
	const queryClient = useQueryClient();
	const careQuery = createQuery(() => careTodayQueryOptions(householdId));
	const view = $derived(careQuery.data ? careTodayViewModel(careQuery.data) : null);
	const rawTasks = $derived.by(() => {
		const map = new Map<string, CareTaskApiItem>();
		const data = careQuery.data;
		if (!data) return map;
		for (const task of [...(data.overdue ?? []), ...(data.today ?? []), ...(data.tomorrow ?? [])]) {
			map.set(task.id, task);
		}
		return map;
	});
	let selectedTask = $state<CareTaskApiItem | null>(null);
	let detailOpen = $state(false);
	let actionError = $state('');
	let actionBusy = $state(false);
	let skipReason = $state('');
	let rescheduleDate = $state('');
	let rescheduleTime = $state('');
	let safetyProducts = $state<SelectOption[]>([]);
	let safetyProductsLoading = $state(false);
	let safetyFormOpen = $state(false);
	let safetyProductKey = $state('');
	let safetyAppliedAt = $state('');
	let toastOpen = $state(false);
	let toastMessage = $state('');
	let queuedLabels = $state<Record<string, string>>({});
	const rescheduleTimeOptions = Array.from({ length: 48 }, (_, index) => {
		const hours = Math.floor(index / 2);
		const minutes = index % 2 === 0 ? '00' : '30';
		const value = `${String(hours).padStart(2, '0')}:${minutes}`;
		return { value, label: value };
	});
	let deepLinkHandled = false;
	let disposed = false;
	let unsubscribeOutbox: (() => void) | null = null;
	let refreshTimer: ReturnType<typeof setTimeout> | null = null;
	let outboxService:
		| (typeof import('#lib/offline'))['appOutbox']
		| null = null;

	function syncQueuedLabels(
		items: Array<{
			payload: unknown;
		}>,
		isCareTaskPayload: (payload: unknown) => boolean,
	): void {
		queuedLabels = Object.fromEntries(
			items
				.filter((item) => isCareTaskPayload(item.payload))
				.map((item) => {
					const payload = item.payload as {
						action: string;
						taskId: string;
						taskTitle: string;
						dueDate?: string;
						dueTime?: string | null;
					};
					return [
						payload.taskId,
						payload.action === 'complete'
							? homeCopy.careQueueItemComplete(payload.taskTitle)
							: payload.action === 'skip'
								? homeCopy.careQueueItemSkip(payload.taskTitle)
								: homeCopy.careQueueItemReschedule(
										payload.taskTitle,
										payload.dueDate ?? '',
										payload.dueTime ?? null,
									),
					];
				}),
		);
	}

	const selectedView = $derived.by<CareTaskView | null>(() => {
		if (!selectedTask || !view) return null;
		return (
			view.tasksById[selectedTask.id] ??
			careTaskViewModel(selectedTask, selectedTask.dueDate === careQuery.data?.date ? 'today' : 'tomorrow')
		);
	});
	const selectedSafety = $derived(
		Boolean(
			selectedTask &&
			(selectedTask.safetyRequired ||
				selectedTask.actions?.safetyFlowRequired ||
				selectedTask.actions?.canComplete === false),
		),
	);
	const selectedHarvest = $derived(
		selectedTask?.taskType.trim().toLowerCase() === 'harvest',
	);
	const errorText = $derived(
		careQuery.isError ? apiErrorMessage(careQuery.error) : '',
	);
	const taskGroups = $derived(view?.groups ?? []);
	const isEmpty = $derived(Boolean(view && view.total === 0));

	function showToast(message: string): void {
		toastMessage = message;
		toastOpen = true;
	}

	async function invalidateCare(): Promise<void> {
		await queryClient.invalidateQueries({ queryKey: homeQueryKeys.careToday(householdId) });
	}

	function closeDetail(): void {
		detailOpen = false;
		selectedTask = null;
		actionError = '';
		safetyFormOpen = false;
		skipReason = '';
		rescheduleDate = '';
		rescheduleTime = '';
		safetyProductKey = '';
		safetyProducts = [];
	}

	function openTask(task: CareTaskApiItem | undefined): void {
		if (!task) return;
		selectedTask = task;
		actionError = '';
		skipReason = '';
		rescheduleDate = task.dueDate;
		rescheduleTime = task.dueTime ?? '';
		safetyFormOpen = false;
		safetyProductKey = '';
		safetyAppliedAt = new Date().toISOString().slice(0, 16);
		detailOpen = true;
		if (
			(task.safetyRequired || task.actions?.safetyFlowRequired) &&
			task.taskType.trim().toLowerCase() !== 'harvest'
		) {
			void loadSafetyProducts();
		}
	}

	async function loadSafetyProducts(): Promise<void> {
		if (safetyProducts.length > 0 || safetyProductsLoading) return;
		safetyProductsLoading = true;
		try {
			const products = await api.listApprovedProducts();
			safetyProducts = products.map((product) => ({
				value: product.productKey,
				label: `${product.name} (${product.productKey})`,
			}));
		} catch (error) {
			actionError = apiErrorMessage(error);
		} finally {
			safetyProductsLoading = false;
		}
	}

	function nextKey(action: string, task: CareTaskApiItem): string {
		const nonce =
			typeof globalThis.crypto?.randomUUID === 'function'
				? globalThis.crypto.randomUUID()
				: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
		return `care:${action}:${task.id}:${task.version}:${nonce}`;
	}

	function markQueued(task: CareTaskApiItem, label: string): void {
		queuedLabels = { ...queuedLabels, [task.id]: label };
		closeDetail();
	}

	function scheduleCareRefresh(): void {
		if (refreshTimer) clearTimeout(refreshTimer);
		refreshTimer = setTimeout(() => {
			refreshTimer = null;
			const pending = outboxService?.items.some(
				(item) =>
					item.payload &&
					typeof item.payload === 'object' &&
					'kind' in item.payload &&
					item.payload.kind === 'care_task',
			);
			if (!pending) void invalidateCare();
		}, 150);
	}

	onMount(() => {
		const handleOnline = () => scheduleCareRefresh();
		window.addEventListener('online', handleOnline);
		void import('#lib/offline').then(({ appOutbox, isCareTaskPayload }) => {
			if (disposed) return;
			outboxService = appOutbox;
			syncQueuedLabels(appOutbox.items, isCareTaskPayload);
			void appOutbox.ready().then(() => {
				if (!disposed) syncQueuedLabels(appOutbox.items, isCareTaskPayload);
			});
			unsubscribeOutbox = appOutbox.subscribe((event) => {
				if (event.type === 'changed') {
					syncQueuedLabels(event.items, isCareTaskPayload);
					return;
				}
				if (event.type === 'processed' && event.item && isCareTaskPayload(event.item.payload)) {
					scheduleCareRefresh();
				}
			});
		});
		return () => {
			disposed = true;
			window.removeEventListener('online', handleOnline);
			if (refreshTimer) clearTimeout(refreshTimer);
			unsubscribeOutbox?.();
		};
	});

	async function enqueueAction(
		task: CareTaskApiItem,
		action: 'complete' | 'skip' | 'reschedule',
		extra: { reason?: string; dueDate?: string; dueTime?: string | null } = {},
	): Promise<void> {
		const { appOutbox } = await import('#lib/offline');
		const idempotencyKey = nextKey(action, task);
		const label =
			action === 'complete'
				? homeCopy.careQueueItemComplete(task.title)
				: action === 'skip'
					? homeCopy.careQueueItemSkip(task.title)
					: homeCopy.careQueueItemReschedule(task.title, extra.dueDate ?? '', extra.dueTime ?? null);
		await appOutbox.enqueue({
			clientTurnId: idempotencyKey,
			idempotencyKey,
			modality: 'care',
			payload: {
				kind: 'care_task',
				action,
				taskId: task.id,
				taskTitle: task.title,
				...(extra.reason?.trim() ? { reason: extra.reason.trim() } : {}),
				...(extra.dueDate ? { dueDate: extra.dueDate, dueTime: extra.dueTime ?? null } : {}),
				expectedVersion: task.version,
			},
		});
		markQueued(task, label);
		showToast(
			action === 'complete'
				? homeCopy.careQueuedToastComplete(task.title)
				: action === 'skip'
					? homeCopy.careQueuedToastSkip(task.title)
					: homeCopy.careQueuedToastReschedule(task.title),
		);
	}

	async function executeAction(
		task: CareTaskApiItem,
		action: 'complete' | 'skip' | 'reschedule',
		extra: { reason?: string; dueDate?: string; dueTime?: string | null } = {},
	): Promise<void> {
		if (actionBusy) return;
		actionBusy = true;
		actionError = '';
		const idempotencyKey = nextKey(action, task);
		if (!isNavigatorOnline()) {
			try {
				await enqueueAction(task, action, extra);
			} catch (error) {
				actionError = apiErrorMessage(error);
			} finally {
				actionBusy = false;
			}
			return;
		}
		try {
			if (action === 'complete') {
				await api.completeCareTask(task.id, { idempotencyKey });
			} else if (action === 'skip') {
				await api.skipCareTask(task.id, {
					...(extra.reason?.trim() ? { reason: extra.reason.trim() } : {}),
					idempotencyKey,
				});
			} else {
				if (!extra.dueDate) {
					actionError = homeCopy.careRescheduleInvalid;
					return;
				}
				await api.rescheduleCareTask(task.id, {
					dueDate: extra.dueDate,
					dueTime: extra.dueTime ?? null,
					expectedVersion: task.version,
					idempotencyKey,
				});
			}
			await invalidateCare();
			showToast(
				action === 'complete'
					? homeCopy.careToastComplete(task.title)
					: action === 'skip'
						? homeCopy.careToastSkip(task.title)
						: homeCopy.careToastReschedule(task.title),
			);
			closeDetail();
		} catch (error) {
			if (isNetworkError(error)) {
				try {
					await enqueueAction(task, action, extra);
					return;
				} catch (queueError) {
					actionError = apiErrorMessage(queueError);
					return;
				}
			}
			actionError = apiErrorMessage(error);
		} finally {
			actionBusy = false;
		}
	}

	async function completeSelected(): Promise<void> {
		if (!selectedTask) return;
		await executeAction(selectedTask, 'complete');
	}

	async function skipSelected(): Promise<void> {
		if (!selectedTask) return;
		await executeAction(selectedTask, 'skip', { reason: skipReason });
	}

	async function rescheduleSelected(): Promise<void> {
		if (!selectedTask) return;
		if (!/^\d{4}-\d{2}-\d{2}$/.test(rescheduleDate)) {
			actionError = homeCopy.careRescheduleInvalid;
			return;
		}
		await executeAction(selectedTask, 'reschedule', {
			dueDate: rescheduleDate,
			dueTime: rescheduleTime.trim() || null,
		});
	}

	async function submitSafetyApplication(): Promise<void> {
		if (!selectedTask || actionBusy) return;
		if (selectedHarvest) {
			// Harvest completion is re-checked server-side via PRE_HARVEST.
			await executeAction(selectedTask, 'complete');
			return;
		}
		if (!safetyProductKey.trim()) {
			actionError = 'Chọn sản phẩm đã được duyệt.';
			return;
		}
		actionBusy = true;
		actionError = '';
		try {
			const appliedAtDate = new Date(safetyAppliedAt || Date.now());
			await api.recordCareTaskApplication(selectedTask.id, {
				productKey: safetyProductKey,
				appliedAt: Number.isNaN(appliedAtDate.getTime())
					? new Date().toISOString()
					: appliedAtDate.toISOString(),
				idempotencyKey: nextKey('application', selectedTask),
			});
			await invalidateCare();
			showToast(homeCopy.careToastComplete(selectedTask.title));
			closeDetail();
		} catch (error) {
			actionError = apiErrorMessage(error);
		} finally {
			actionBusy = false;
		}
	}

	function openSafetyFlow(): void {
		if (selectedHarvest) {
			void submitSafetyApplication();
			return;
		}
		safetyFormOpen = true;
		if (safetyProducts.length === 0) void loadSafetyProducts();
	}

	$effect(() => {
		if (deepLinkHandled) return;
		const taskId = page.url.searchParams.get('taskId')?.trim();
		if (!taskId) return;
		const task = rawTasks.get(taskId);
		if (!task) return;
		deepLinkHandled = true;
		openTask(task);
	});

</script>

<section
	class="flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4"
	aria-label="Nhắc chăm sóc"
>
	<header class="flex flex-col gap-1">
		<h2 class="type-section m-0 text-ink">Nhắc chăm sóc</h2>
		{#if view?.dateLabel}
			<p class="m-0 type-caption text-ink-2">Lịch chăm sóc hôm nay · {view.dateLabel}</p>
		{/if}
	</header>

	{#if careQuery.isPending}
		<div class="flex flex-col gap-2" role="status">
			<Skeleton class="h-12 w-full rounded-block" />
			<Skeleton class="h-12 w-full rounded-block" />
			<p class="m-0 type-caption text-ink-2">{homeCopy.careLoading}</p>
		</div>
	{:else if errorText && !view}
		<InlineBanner
			tone="danger"
			title={homeCopy.careErrorTitle}
			description={errorText}
			actionLabel={homeCopy.retryLabel}
			onAction={() => void careQuery.refetch()}
		/>
	{:else if isEmpty}
		<EmptyState
			title={homeCopy.careEmptyTitle}
			description={homeCopy.careEmptyDescription}
		/>
	{:else if view}
		{#if errorText}
			<InlineBanner
				tone="warn"
				title={homeCopy.careErrorTitle}
				description={errorText}
				actionLabel={homeCopy.retryLabel}
				onAction={() => void careQuery.refetch()}
			/>
		{/if}
		{#each taskGroups as group (group.key)}
			{#if group.tasks.length > 0}
				<div class="flex flex-col gap-2">
					<h3 class="type-card-title m-0 text-ink">{group.title}</h3>
					{#each group.tasks as task (task.id)}
						{@const raw = rawTasks.get(task.id)}
						<article class="flex flex-col gap-1.5 rounded-block border border-line-soft bg-surface-tint p-3">
							<div class="flex items-start justify-between gap-2">
								<div class="flex min-w-0 flex-1 flex-col gap-0.5">
									<span class="type-caption text-ink-2">{task.timeLabel}</span>
									<h4 class="m-0 text-16 font-semibold text-ink">{task.title}</h4>
									{#if task.targetName}
										<span class="type-caption text-ink-2">{task.targetName}</span>
									{/if}
									{#if task.note}
										<span class="type-caption text-ink-2">{task.note}</span>
									{/if}
								</div>
								<span class="shrink-0 type-caption font-medium text-green-700">
									{careStatusLabel(task.status ?? 'pending')}
								</span>
							</div>
							{#if queuedLabels[task.id]}
								<span class="type-caption font-medium text-orange-ink">{queuedLabels[task.id]}</span>
							{/if}
							<div class="flex flex-wrap gap-2">
								<Button
									variant="tonal-green"
									size="m"
									disabled={!raw}
									onclick={() => openTask(raw)}
								>
									Xem chi tiết
								</Button>
							</div>
						</article>
					{/each}
				</div>
			{/if}
		{/each}
	{/if}
</section>

<BottomSheet bind:open={detailOpen} title={selectedTask?.title ?? homeCopy.careDetailTitle}>
	{#if selectedTask}
		<div class="flex max-h-[70dvh] flex-col gap-3 overflow-y-auto pb-3">
			{#if actionError}
				<InlineBanner tone="danger" title={homeCopy.careActionErrorTitle} description={actionError} />
			{/if}
			<div class="flex flex-col gap-1">
				<span class="type-caption text-ink-2">{homeCopy.careDetailTargetLabel}</span>
				<span class="text-15 font-medium text-ink">
					{selectedView?.targetName ?? selectedTask.unit?.speciesLabel ?? 'Chưa gắn đơn vị'}
				</span>
			</div>
			<div class="flex flex-col gap-1">
				<span class="type-caption text-ink-2">{homeCopy.careDetailTimeLabel}</span>
				<span class="text-15 font-medium text-ink">
					{selectedView?.timeLabel ?? selectedTask.dueDate}
					{#if selectedTask.dueDate}
						· {selectedTask.dueDate}
					{/if}
				</span>
			</div>
			{#if selectedTask.instructions}
				<div class="flex flex-col gap-1">
					<span class="type-caption text-ink-2">{homeCopy.careDetailInstructionsLabel}</span>
					<span class="text-15 text-ink">{selectedTask.instructions}</span>
				</div>
			{/if}
			<div class="flex flex-col gap-1">
				<span class="type-caption text-ink-2">{homeCopy.careDetailStatusLabel}</span>
				<span class="text-15 font-medium text-ink">
					{selectedView
						? careStatusLabel(selectedView.status ?? 'pending')
						: selectedTask.status}
				</span>
			</div>

			{#if selectedSafety}
				<InlineBanner
					tone="warn"
					title={homeCopy.careSafetyTitle}
					description={homeCopy.careSafetyDescription}
				/>
			{/if}

			{#if selectedSafety && !selectedHarvest}
				<Button variant="primary" size="l" full loading={actionBusy} onclick={openSafetyFlow}>
					{homeCopy.careSafetyCta}
				</Button>
				{#if safetyFormOpen}
					<div class="flex flex-col gap-2 rounded-block border border-line-soft bg-surface-tint p-3">
						<SelectCombobox
							label="Sản phẩm đã duyệt"
							options={safetyProducts}
							bind:value={safetyProductKey}
							loading={safetyProductsLoading}
							placeholder="Chọn sản phẩm"
						/>
						<DateTimePicker
							label="Thời điểm sử dụng"
							bind:value={safetyAppliedAt}
							mode="datetime"
						/>
						<Button
							variant="primary"
							size="l"
							full
							loading={actionBusy}
							onclick={() => void submitSafetyApplication()}
						>
							{homeCopy.careCompleteCta}
						</Button>
					</div>
				{/if}
			{:else if selectedHarvest && selectedSafety}
				<Button
					variant="primary"
					size="l"
					full
					loading={actionBusy}
					onclick={() => void submitSafetyApplication()}
				>
					{homeCopy.careCompleteCta}
				</Button>
			{:else}
				{#if selectedTask.actions?.canComplete !== false}
					<Button variant="primary" size="l" full loading={actionBusy} onclick={() => void completeSelected()}>
						{homeCopy.careCompleteCta}
					</Button>
				{/if}
			{/if}

			{#if selectedTask.actions?.canSkip !== false}
				<div class="flex flex-col gap-2 border-t border-line-soft pt-3">
					<TextField
						label={homeCopy.careSkipReasonLabel}
						placeholder={homeCopy.careSkipReasonPlaceholder}
						bind:value={skipReason}
					/>
					<Button variant="tonal-green" size="m" loading={actionBusy} onclick={() => void skipSelected()}>
						{homeCopy.careSkipCta}
					</Button>
				</div>
			{/if}

			{#if selectedTask.actions?.canReschedule !== false}
				<div class="flex flex-col gap-2 border-t border-line-soft pt-3">
					<span class="text-15 font-medium text-ink">{homeCopy.careRescheduleLabel}</span>
					<p class="m-0 type-caption text-ink-2">{homeCopy.careRescheduleHint}</p>
					<DateTimePicker label="Ngày mới" bind:value={rescheduleDate} mode="date" />
					<SelectCombobox
						label="Giờ mới (tuỳ chọn)"
						options={rescheduleTimeOptions}
						bind:value={rescheduleTime}
						placeholder="Không chọn giờ"
						searchable={false}
					/>
					<Button variant="tonal-blue" size="m" loading={actionBusy} onclick={() => void rescheduleSelected()}>
						{homeCopy.careRescheduleCta}
					</Button>
				</div>
			{/if}
		</div>
	{/if}
</BottomSheet>

<Toast bind:open={toastOpen} message={toastMessage} />
