<script lang="ts">
	import { onMount } from 'svelte';
	import AdminButton from '#lib/components/admin/AdminButton.svelte';
	import AdminDialog from '#lib/components/admin/AdminDialog.svelte';
	import AdminInput from '#lib/components/admin/AdminInput.svelte';
	import AdminSelect from '#lib/components/admin/AdminSelect.svelte';
	import AdminTable from '#lib/components/admin/AdminTable.svelte';
	import AdminTextarea from '#lib/components/admin/AdminTextarea.svelte';
	import { ApiError, apiErrorMessage } from '#lib/kernel/api';
	import { page } from '$app/state';
	import { type AdminClient, adminClient } from '../admin-client';
	import { adminCopy } from '../constants';
	import {
		daysFromToday,
		formatDate,
		formatDateTime,
		formatVnd
	} from '../format';
	import type {
		AdminPlan,
		AdminSubscriptionItem,
		AdminSubscriptionsPage
	} from '../types';
	import AdminPagination from './AdminPagination.svelte';

	interface Props {
		client?: AdminClient;
	}

	let { client = adminClient }: Props = $props();
	const copy = adminCopy.subscriptions;

	type View = 'pending' | 'active' | 'attention';
	type DialogState = {
		type: 'approve' | 'reject' | 'cancel';
		item: AdminSubscriptionItem;
	};

	let view = $state<View>('pending');
	let planId = $state('');
	let searchDraft = $state('');
	let search = $state('');
	let pageNumber = $state(1);
	const limit = 10;
	let data = $state<AdminSubscriptionsPage | null>(null);
	let plans = $state<AdminPlan[]>([]);
	let loading = $state(true);
	let error = $state('');
	let actionError = $state('');
	let dialog = $state<DialogState | null>(null);
	let amountVnd = $state('');
	let note = $state('');
	let fieldError = $state('');
	let actionSubmitting = $state(false);

	const counts = $derived(
		data?.counts ?? { pending: 0, active: 0, attention: 0 }
	);
	const planOptions = $derived([
		{ value: '', label: `${copy.planFilter}: ${adminCopy.common.all}` },
		...plans.map((plan) => ({ value: plan.id, label: `${plan.code} · ${plan.name}` }))
	]);
	const columns = $derived(
		view === 'pending'
			? [
					{ label: copy.columns.household },
					{ label: copy.columns.plan },
					{ label: copy.columns.months, align: 'right' as const },
					{ label: copy.columns.price, align: 'right' as const },
					{ label: copy.columns.transfer },
					{ label: copy.columns.createdAt },
					{ label: copy.columns.actions }
				]
			: view === 'active'
				? [
						{ label: copy.columns.household },
						{ label: copy.columns.plan },
						{ label: copy.columns.startsOn },
						{ label: copy.columns.expiresOn },
						{ label: copy.columns.amount, align: 'right' as const },
						{ label: copy.columns.actions }
					]
				: [
						{ label: copy.columns.household },
						{ label: copy.columns.plan },
						{ label: copy.columns.expiresOn },
						{ label: copy.columns.actions }
					]
	);
	const approveAmountDiffers = $derived.by(() => {
		if (dialog?.type !== 'approve') return false;
		const value = Number(amountVnd);
		return Number.isFinite(value) && value !== dialog.item.priceVnd;
	});

	async function loadSubscriptions(): Promise<void> {
		loading = true;
		error = '';
		try {
			data = await client.listSubscriptions({
				view,
				...(planId ? { planId } : {}),
				...(search ? { search } : {}),
				page: pageNumber,
				limit
			});
		} catch (cause) {
			error = apiErrorMessage(cause);
		} finally {
			loading = false;
		}
	}

	async function loadPlans(): Promise<void> {
		try {
			plans = await client.listPlans();
		} catch {
			plans = [];
		}
	}

	onMount(() => {
		const query = page.url.searchParams;
		const initialView = query.get('view');
		if (initialView === 'pending' || initialView === 'active' || initialView === 'attention') {
			view = initialView;
		}
		planId = query.get('planId') ?? '';
		search = query.get('search') ?? '';
		searchDraft = search;
		void loadPlans();
		void loadSubscriptions();
	});

	function changeView(next: View): void {
		if (view === next) return;
		view = next;
		pageNumber = 1;
		void loadSubscriptions();
	}

	function changePlan(next: string): void {
		planId = next;
		pageNumber = 1;
		void loadSubscriptions();
	}

	function submitSearch(event: SubmitEvent): void {
		event.preventDefault();
		search = searchDraft.trim();
		pageNumber = 1;
		void loadSubscriptions();
	}

	function openDialog(type: DialogState['type'], item: AdminSubscriptionItem): void {
		actionError = '';
		fieldError = '';
		note = '';
		amountVnd = type === 'approve' ? String(item.priceVnd) : '';
		dialog = { type, item };
	}

	async function submitDialog(): Promise<void> {
		if (!dialog || actionSubmitting) return;
		const { type, item } = dialog;
		fieldError = '';
		actionError = '';
		if (type === 'approve') {
			const amount = Number(amountVnd);
			if (!Number.isInteger(amount) || amount < 0) {
				fieldError = 'Số tiền phải là số nguyên không âm.';
				return;
			}
			actionSubmitting = true;
			try {
				await client.approveSubscription(item.id, {
					planId: item.planId,
					months: item.months,
					priceVnd: item.priceVnd,
					amountVnd: amount,
					...(note.trim() ? { note: note.trim() } : {})
				});
				dialog = null;
				await loadSubscriptions();
			} catch (cause) {
				actionError = apiErrorMessage(cause);
				if (cause instanceof ApiError && cause.status === 409) {
					dialog = null;
					await loadSubscriptions();
				}
			} finally {
				actionSubmitting = false;
			}
			return;
		}
		if (!note.trim()) {
			fieldError = 'Cần ghi rõ lý do.';
			return;
		}
		actionSubmitting = true;
		try {
			if (type === 'reject') {
				await client.rejectSubscription(item.id, { note: note.trim() });
			} else {
				await client.cancelSubscription(item.id, { note: note.trim() });
			}
			dialog = null;
			await loadSubscriptions();
		} catch (cause) {
			actionError = apiErrorMessage(cause);
			if (cause instanceof ApiError && cause.status === 409) {
				dialog = null;
				await loadSubscriptions();
			}
		} finally {
			actionSubmitting = false;
		}
	}

	function expirySummary(item: AdminSubscriptionItem): string {
		const days = daysFromToday(item.expiresOn);
		if (days === null) return '—';
		if (days < 0) return `Quá hạn ${-days} ngày`;
		return `Còn ${days} ngày`;
	}
</script>

<div class="admin-content">
	<div class="admin-page-head">
		<div>
			<h1 class="admin-page-title">{copy.title}</h1>
			<p class="admin-page-sub">{copy.subtitle}</p>
		</div>
	</div>

	{#if actionError}
		<div class="admin-notice admin-notice-danger" role="alert">
			<strong>Không thực hiện được thao tác</strong>
			<span>{actionError}</span>
		</div>
	{/if}

	<div class="admin-tabs" role="tablist" aria-label={copy.title}>
		{#each [
			{ value: 'pending' as const, label: copy.tabs.pending, count: counts.pending },
			{ value: 'active' as const, label: copy.tabs.active, count: counts.active },
			{ value: 'attention' as const, label: copy.tabs.attention, count: counts.attention }
		] as tab (tab.value)}
			<button
				type="button"
				role="tab"
				aria-selected={view === tab.value}
				class="admin-tab{view === tab.value ? ' active' : ''}"
				onclick={() => changeView(tab.value)}
			>
				{tab.label} ({tab.count})
			</button>
		{/each}
	</div>

	<div class="admin-toolbar" style="margin-bottom: 12px">
		<form onsubmit={submitSearch} class="admin-toolbar" style="align-items: flex-end">
			<div style="width: min(360px, 70vw)">
				<AdminInput
					aria-label={copy.searchPlaceholder}
					placeholder={copy.searchPlaceholder}
					bind:value={searchDraft}
				/>
			</div>
			<AdminButton type="submit" variant="secondary">
				{adminCopy.common.search}
			</AdminButton>
		</form>
		<div style="width: 240px">
			<AdminSelect
				label={copy.planFilter}
				bind:value={planId}
				options={planOptions}
				onchange={(event) => changePlan(event.currentTarget.value)}
			/>
		</div>
	</div>

	<AdminTable
		{columns}
		{loading}
		error={error ? `${copy.loadError}. ${error}` : ''}
		onRetry={() => void loadSubscriptions()}
		empty={(data?.items.length ?? 0) === 0}
		emptyTitle={copy.empty[view]}
	>
		{#each data?.items ?? [] as item (item.id)}
			<tr>
				<td data-label={copy.columns.household}>
					<div>
						<strong>{item.household.displayName}</strong>
						<div class="admin-muted">{item.household.email ?? '—'}</div>
						<div class="admin-muted">{item.household.phone ?? '—'}</div>
					</div>
				</td>
				<td data-label={copy.columns.plan}>{item.planName}</td>
				{#if view === 'pending'}
					<td data-label={copy.columns.months} class="num">{item.months}</td>
					<td data-label={copy.columns.price} class="num">{formatVnd(item.priceVnd)}</td>
					<td data-label={copy.columns.transfer}><span class="admin-mono">{item.transferContent}</span></td>
					<td data-label={copy.columns.createdAt}>{formatDateTime(item.createdAt)}</td>
				{:else if view === 'active'}
					<td data-label={copy.columns.startsOn}>{formatDate(item.startsOn)}</td>
					<td data-label={copy.columns.expiresOn}>{formatDate(item.expiresOn)}</td>
					<td data-label={copy.columns.amount} class="num">
						{formatVnd(item.amountVnd ?? 0)}
					</td>
				{:else}
					<td data-label={copy.columns.expiresOn}>
						{formatDate(item.expiresOn)}
						<div class="admin-muted">{expirySummary(item)}</div>
					</td>
				{/if}
				<td data-label={copy.columns.actions} class="actions">
					{#if view === 'pending'}
						<AdminButton variant="primary" size="sm" onclick={() => openDialog('approve', item)}>
							{copy.actions.approve}
						</AdminButton>
						<AdminButton variant="danger" size="sm" onclick={() => openDialog('reject', item)}>
							{copy.actions.reject}
						</AdminButton>
					{:else}
						<AdminButton variant="danger" size="sm" onclick={() => openDialog('cancel', item)}>
							{copy.actions.cancel}
						</AdminButton>
					{/if}
				</td>
			</tr>
		{/each}
	</AdminTable>

	<AdminPagination
		page={pageNumber}
		total={data?.total ?? 0}
		{limit}
		{loading}
		onPageChange={(next) => {
			pageNumber = next;
			void loadSubscriptions();
		}}
	/>

	<AdminDialog
		open={dialog !== null}
		title={
			dialog?.type === 'approve'
				? copy.approve.title
				: dialog?.type === 'reject'
					? copy.reject.title
					: copy.cancel.title
		}
		description={dialog
			? `${dialog.item.household.displayName} · ${dialog.item.planName} · ${dialog.item.months} tháng`
			: undefined}
		onClose={() => (dialog = null)}
	>
		{#if dialog}
			{#if actionError}
				<div class="admin-notice admin-notice-danger" role="alert">
					<strong>Không thực hiện được thao tác</strong>
					<span>{actionError}</span>
				</div>
			{/if}
			{#if dialog.type === 'approve'}
				{#if dialog.item.lastApproved}
					<p class="admin-muted" style="margin: 0">
						{copy.approve.lastApproved(
							formatDateTime(dialog.item.lastApproved.decidedAt),
							dialog.item.lastApproved.amountVnd !== null
								? formatVnd(dialog.item.lastApproved.amountVnd)
								: ''
						)}
					</p>
				{/if}
				<AdminInput
					label={copy.approve.amount}
					type="number"
					min="0"
					step="1"
					bind:value={amountVnd}
					required
				/>
				{#if approveAmountDiffers}
					<div class="admin-notice admin-notice-warning" role="note">
						{copy.approve.warning(formatVnd(dialog.item.priceVnd))}
					</div>
				{/if}
				<AdminTextarea label={copy.approve.note} bind:value={note} rows={2} />
			{:else}
				<div class="admin-notice admin-notice-warning">
					<span>
						{dialog.type === 'reject' ? copy.reject.hint : copy.cancel.hint}
					</span>
					{#if dialog.type === 'cancel'}
						<span>{copy.cancel.chained}</span>
					{/if}
				</div>
				<AdminTextarea
					label={dialog.type === 'reject' ? copy.reject.reason : copy.cancel.reason}
					bind:value={note}
					rows={3}
					required
					error={fieldError}
				/>
			{/if}
			{#if dialog.type === 'approve' && fieldError}
				<span class="admin-error-text" role="alert">{fieldError}</span>
			{/if}
			<div class="admin-dialog-actions">
				<AdminButton variant="secondary" onclick={() => (dialog = null)}>
					{adminCopy.common.cancel}
				</AdminButton>
				<AdminButton
					variant={dialog.type === 'approve' ? 'primary' : 'danger'}
					loading={actionSubmitting}
					onclick={() => void submitDialog()}
				>
					{dialog.type === 'approve'
						? copy.actions.confirmApprove
						: dialog.type === 'reject'
							? copy.actions.confirmReject
							: copy.actions.confirmCancel}
				</AdminButton>
			</div>
		{/if}
	</AdminDialog>
</div>
