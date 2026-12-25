<script lang="ts">
	import { onMount } from 'svelte';
	import AdminButton from '#lib/components/admin/AdminButton.svelte';
	import AdminInput from '#lib/components/admin/AdminInput.svelte';
	import AdminPanel from '#lib/components/admin/AdminPanel.svelte';
	import AdminSelect from '#lib/components/admin/AdminSelect.svelte';
	import AdminStatusBadge from '#lib/components/admin/AdminStatusBadge.svelte';
	import AdminTable from '#lib/components/admin/AdminTable.svelte';
	import AdminTextarea from '#lib/components/admin/AdminTextarea.svelte';
	import { ApiError, apiErrorMessage } from '#lib/kernel/api';
	import { type AdminClient, adminClient } from '../admin-client';
	import {
		adminCopy,
		adminSubscriptionStatusLabel
	} from '../constants';
	import {
		formatDate,
		formatDateTime,
		formatVnd,
		limitLabel,
		subscriptionExpiresOn,
		subscriptionStatusTone,
		todayVietnamDate
	} from '../format';
	import type {
		AdminHouseholdDetail,
		AdminHouseholdsPage,
		AdminPlanPreviewOption
	} from '../types';
	import AdminPagination from './AdminPagination.svelte';

	interface Props {
		client?: AdminClient;
	}

	let { client = adminClient }: Props = $props();
	const copy = adminCopy.households;
	const detailCopy = copy.detail;
	type AssignMode = 'CUSTOM' | 'EXTEND';

	let searchDraft = $state('');
	let search = $state('');
	let pageNumber = $state(1);
	const limit = 10;
	let data = $state<AdminHouseholdsPage | null>(null);
	let loading = $state(true);
	let error = $state('');

	let selectedId = $state<string | null>(null);
	let detail = $state<AdminHouseholdDetail | null>(null);
	let detailLoading = $state(false);
	let detailError = $state('');
	let detailNotice = $state('');
	let assignError = $state('');
	let assignMode = $state<AssignMode>('CUSTOM');
	let selectedPlanId = $state('');
	let assignStartsOn = $state('');
	let assignMonths = $state('1');
	let assignAmount = $state('');
	let assignNote = $state('');
	let assigning = $state(false);
	let lastSuggestedPlan = '';
	let lastSuggestedMonths = '1';
	let lastStartPlan = '';

	const activeSubscription = $derived.by(() => {
		const currentId = detail?.snapshot.subscription?.id;
		if (!currentId) return null;
		return detail?.subscriptions.find((item) => item.id === currentId) ?? null;
	});
	const selectedPlanOption = $derived<AdminPlanPreviewOption | undefined>(
		detail?.plans.find((item) => item.plan.id === selectedPlanId) ??
			detail?.plans[0]
	);
	const canExtend = $derived.by(
		() =>
			Boolean(detail) &&
			Boolean(activeSubscription) &&
			(detail?.plans ?? []).some(
				(item) => item.plan.id === activeSubscription?.planId
			)
	);
	const planOptions = $derived(
		(detail?.plans ?? []).map((item) => ({
			value: item.plan.id,
			label: `${item.plan.name} — ${formatVnd(item.plan.monthlyPriceVnd)}/tháng`
		}))
	);
	const monthlyPrice = $derived.by(() => {
		if (selectedPlanOption) return selectedPlanOption.plan.monthlyPriceVnd;
		if (
			activeSubscription &&
			activeSubscription.planId === selectedPlanId &&
			activeSubscription.months > 0
		) {
			return Math.round(
				activeSubscription.priceVnd / activeSubscription.months
			);
		}
		return 0;
	});
	const monthOptions = Array.from({ length: 12 }, (_, index) => ({
		value: String(index + 1),
		label: `${index + 1} tháng`
	}));
	const modeOptions = $derived([
		{ value: 'CUSTOM', label: detailCopy.modes.custom },
		...(canExtend ? [{ value: 'EXTEND', label: detailCopy.modes.extend }] : [])
	]);
	const suggestedAmount = $derived(
		monthlyPrice * (Number(assignMonths) || 1)
	);
	const assignEndsOn = $derived.by(() => {
		const months = Number(assignMonths) || 0;
		if (months < 1) return '';
		if (assignMode === 'EXTEND') {
			if (!activeSubscription?.startsOn) return '';
			return subscriptionExpiresOn(
				activeSubscription.startsOn,
				activeSubscription.months +
					activeSubscription.carriedMonths +
					months
			);
		}
		if (!/^\d{4}-\d{2}-\d{2}$/.test(assignStartsOn)) return '';
		const usesPreview =
			selectedPlanOption &&
			assignStartsOn === selectedPlanOption.preview.startsOn;
		const carried = usesPreview ? selectedPlanOption.preview.carriedMonths : 0;
		return subscriptionExpiresOn(assignStartsOn, months + carried);
	});
	const activeCarriedMonths = $derived.by(() => {
		if (assignMode !== 'CUSTOM' || !selectedPlanOption) return 0;
		if (assignStartsOn !== selectedPlanOption.preview.startsOn) return 0;
		return selectedPlanOption.preview.carriedMonths;
	});
	const listColumns = [
		{ label: copy.columns.household },
		{ label: copy.columns.email },
		{ label: copy.columns.phone },
		{ label: copy.columns.plan },
		{ label: copy.columns.expiresOn },
		{ label: copy.columns.questions, align: 'right' as const },
		{ label: copy.columns.scans, align: 'right' as const },
		{ label: copy.columns.actions }
	];
	const historyColumns = [
		{ label: detailCopy.historyColumns.plan },
		{ label: detailCopy.historyColumns.months, align: 'right' as const },
		{ label: detailCopy.historyColumns.price, align: 'right' as const },
		{ label: detailCopy.historyColumns.amount, align: 'right' as const },
		{ label: detailCopy.historyColumns.status },
		{ label: detailCopy.historyColumns.period },
		{ label: detailCopy.historyColumns.note },
		{ label: detailCopy.historyColumns.createdAt }
	];

	async function loadList(): Promise<void> {
		loading = true;
		error = '';
		try {
			data = await client.listHouseholds({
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

	async function loadDetail(id: string): Promise<void> {
		detailLoading = true;
		detailError = '';
		try {
			detail = await client.getHousehold(id);
			// Preselect the plan the household is on; new accounts start from the
			// first purchasable plan. Keeps the form aligned with what the user sees.
			const currentPlanId = detail.snapshot.subscription
				? (detail.snapshot.plan?.id ?? '')
				: '';
			const defaultOption =
				detail.plans.find((item) => item.plan.id === currentPlanId) ??
				detail.plans[0];
			const defaultPlanId = defaultOption?.plan.id ?? '';
			assignMode = 'CUSTOM';
			selectedPlanId = defaultPlanId;
			assignStartsOn = defaultOption?.preview.startsOn ?? todayVietnamDate();
			assignMonths = '1';
			assignAmount = String(defaultOption?.plan.monthlyPriceVnd ?? 0);
			assignNote = '';
			assignError = '';
			lastSuggestedPlan = defaultPlanId;
			lastSuggestedMonths = '1';
			lastStartPlan = defaultPlanId;
		} catch (cause) {
			detailError = apiErrorMessage(cause);
			detail = null;
		} finally {
			detailLoading = false;
		}
	}

	async function openDetail(id: string): Promise<void> {
		selectedId = id;
		detailNotice = '';
		assignError = '';
		await loadDetail(id);
	}

	function backToList(): void {
		selectedId = null;
		detail = null;
		detailError = '';
		detailNotice = '';
		assignError = '';
		void loadList();
	}

	function changeMode(next: AssignMode): void {
		assignMode = next;
		assignError = '';
		assignMonths = '1';
		if (next === 'EXTEND' && activeSubscription) {
			selectedPlanId = activeSubscription.planId;
			lastSuggestedPlan = selectedPlanId;
		} else if (next === 'CUSTOM' && selectedPlanOption) {
			assignStartsOn = selectedPlanOption.preview.startsOn;
			lastStartPlan = selectedPlanOption.plan.id;
		}
	}

	onMount(() => {
		void loadList();
	});

	$effect(() => {
		if (!detail || !selectedPlanOption) return;
		if (
			selectedPlanId !== lastSuggestedPlan ||
			assignMonths !== lastSuggestedMonths
		) {
			lastSuggestedPlan = selectedPlanId;
			lastSuggestedMonths = assignMonths;
			assignAmount = String(
				monthlyPrice * (Number(assignMonths) || 1)
			);
		}
		if (
			assignMode === 'CUSTOM' &&
			selectedPlanId !== lastStartPlan
		) {
			lastStartPlan = selectedPlanId;
			assignStartsOn = selectedPlanOption.preview.startsOn;
		}
	});

	function submitSearch(event: SubmitEvent): void {
		event.preventDefault();
		search = searchDraft.trim();
		pageNumber = 1;
		void loadList();
	}

	async function submitAssign(): Promise<void> {
		if (!detail || assigning) return;
		assignError = '';
		detailNotice = '';
		const amount = Number(assignAmount);
		if (!Number.isInteger(amount) || amount < 0) {
			assignError = 'Số tiền phải là số nguyên không âm.';
			return;
		}
		const months = Number(assignMonths);
		if (!Number.isInteger(months) || months < 1 || months > 12) {
			assignError = 'Số tháng phải từ 1 đến 12.';
			return;
		}
		if (assignMode === 'EXTEND') {
			if (!activeSubscription) {
				assignError = detailCopy.noActiveSubscription;
				return;
			}
		} else {
			if (!selectedPlanOption) return;
			if (!/^\d{4}-\d{2}-\d{2}$/.test(assignStartsOn)) {
				assignError = 'Vui lòng chọn ngày bắt đầu hợp lệ.';
				return;
			}
		}
		const planId =
			assignMode === 'EXTEND'
				? activeSubscription?.planId
				: selectedPlanOption?.plan.id;
		if (!planId) return;
		assigning = true;
		try {
			await client.assignSubscription(detail.household.id, {
				planId,
				months,
				amountVnd: amount,
				...(assignMode === 'EXTEND'
					? { mode: 'EXTEND' as const }
					: {
							mode: 'CUSTOM' as const,
							startsOn: assignStartsOn
						}),
				...(assignNote.trim() ? { note: assignNote.trim() } : {})
			});
			await loadDetail(detail.household.id);
			detailNotice =
				assignMode === 'EXTEND'
					? 'Đã mua thêm tháng cho người dùng.'
					: 'Đã lưu gói cho người dùng.';
		} catch (cause) {
			assignError = apiErrorMessage(cause);
			if (cause instanceof ApiError && cause.status === 409) {
				await loadDetail(detail.household.id);
			}
		} finally {
			assigning = false;
		}
	}
</script>

<div class="admin-content">
	{#if selectedId}
		<div class="admin-page-head">
			<div>
				<h1 class="admin-page-title">
					{detail?.household.displayName ?? adminCopy.common.loading}
				</h1>
				{#if detail}
					<p class="admin-page-sub">
						{detail.household.email ?? '—'} · {detail.household.phone ?? '—'}
					</p>
				{/if}
			</div>
			<div class="admin-actions-row">
				<AdminButton variant="secondary" onclick={backToList}>
					{adminCopy.common.back}
				</AdminButton>
			</div>
		</div>

		{#if detailLoading}
			<AdminPanel><p class="admin-muted" role="status">{adminCopy.common.loading}</p></AdminPanel>
		{:else if detailError}
			<AdminPanel>
				<div class="admin-table-error" role="alert">
					<p style="margin: 0 0 10px">{detailError}</p>
					<AdminButton
						variant="secondary"
						size="sm"
						onclick={() => {
							if (selectedId) void loadDetail(selectedId);
						}}
					>
						{adminCopy.common.retry}
					</AdminButton>
				</div>
			</AdminPanel>
		{:else if detail}
			{#if detailNotice}
				<div class="admin-notice admin-notice-info" role="status">{detailNotice}</div>
			{/if}
			<AdminPanel title={detailCopy.currentPlan}>
				<dl class="admin-kv">
					<dt>Người dùng</dt>
					<dd>{detail.household.displayName}</dd>
					<dt>{detailCopy.email}</dt>
					<dd>{detail.household.email ?? '—'}</dd>
					<dt>{detailCopy.phone}</dt>
					<dd>{detail.household.phone ?? '—'}</dd>
					<dt>{detailCopy.transferContent}</dt>
					<dd><span class="admin-mono">{detail.household.transferContent}</span></dd>
					<dt>{detailCopy.currentPlan}</dt>
					<dd>{detail.snapshot.plan?.name ?? copy.unactivated}</dd>
					<dt>{detailCopy.expiresOn}</dt>
					<dd>
						{detail.snapshot.subscription
							? formatDate(detail.snapshot.subscription.expiresOn)
							: '—'}
					</dd>
					{#if detail.snapshot.paidThrough}
						<dt>{detailCopy.paidThrough}</dt>
						<dd>{formatDate(detail.snapshot.paidThrough)}</dd>
					{/if}
					<dt>{detailCopy.usage}</dt>
					<dd>
						<div>
							Câu hỏi: {detail.snapshot.usage.QUESTION.used}/
							{limitLabel(detail.snapshot.usage.QUESTION.limit)}
						</div>
						<div>
							Quét ảnh: {detail.snapshot.usage.SCAN.used}/
							{limitLabel(detail.snapshot.usage.SCAN.limit)}
						</div>
					</dd>
				</dl>
			</AdminPanel>

			{#if detail.pending}
				<div class="admin-notice admin-notice-warning">
					<strong>{detailCopy.pendingTitle}</strong>
					<span>
						{detailCopy.pendingDescription(detail.pending.planName, detail.pending.months)}
					</span>
					<div class="admin-actions-row">
						<a
							class="admin-btn admin-btn-secondary admin-btn-sm"
							href={`/admin?view=pending&search=${encodeURIComponent(detail.household.loginIdentifier)}`}
						>
							{detailCopy.openPending}
						</a>
					</div>
				</div>
			{:else}
				<AdminPanel title={detailCopy.assignTitle}>
					{#if detail.plans.length === 0}
						<p class="admin-muted" style="margin: 0">Chưa có gói nào đang bán.</p>
					{:else}
						{#if assignError}
							<div class="admin-notice admin-notice-danger" role="alert">{assignError}</div>
						{/if}
						<div class="admin-form-grid">
							<AdminSelect
								label={detailCopy.mode}
								bind:value={assignMode}
								options={modeOptions}
								onchange={(event) =>
									changeMode(event.currentTarget.value as AssignMode)}
							/>
							<AdminSelect
								label={detailCopy.plan}
								bind:value={selectedPlanId}
								options={planOptions}
								disabled={assignMode === 'EXTEND'}
							/>
							<AdminSelect
								label={assignMode === 'EXTEND' ? detailCopy.addMonths : detailCopy.months}
								bind:value={assignMonths}
								options={monthOptions}
							/>
							{#if assignMode === 'CUSTOM'}
								<AdminInput
									label={detailCopy.startsOn}
									placeholder="YYYY-MM-DD"
									maxlength={10}
									inputmode="numeric"
									bind:value={assignStartsOn}
									required
									hint={detailCopy.modeHint}
								/>
							{:else}
								<AdminInput
									label={detailCopy.startsOn}
									value={activeSubscription?.startsOn ?? ''}
									disabled
									hint={detailCopy.extendHint}
								/>
							{/if}
							<AdminInput
								label={detailCopy.amount}
								type="number"
								min="0"
								step="1"
								bind:value={assignAmount}
								required
								hint={detailCopy.suggestedAmount(formatVnd(suggestedAmount))}
							/>
							<AdminTextarea label={detailCopy.note} bind:value={assignNote} rows={2} />
						</div>
						{#if assignMode === 'EXTEND' && !activeSubscription}
							<div class="admin-notice admin-notice-warning" style="margin-top: 12px">
								{detailCopy.noActiveSubscription}
							</div>
						{/if}
						{#if assignEndsOn}
							<div class="admin-notice admin-notice-info" style="margin-top: 12px">
								<span>{detailCopy.newEnd(formatDate(assignEndsOn))}</span>
								{#if activeCarriedMonths > 0}
									<span>{detailCopy.carriedMonths(activeCarriedMonths)}</span>
								{/if}
							</div>
						{/if}
						{#if assignMode === 'CUSTOM' && selectedPlanOption?.preview.dropsCurrentPlan && assignStartsOn === selectedPlanOption.preview.startsOn}
							<div class="admin-notice admin-notice-warning" style="margin-top: 8px">
								{detailCopy.dropsCurrentPlan}
							</div>
						{/if}
						<div class="admin-actions-row" style="margin-top: 16px">
							<AdminButton
								variant="primary"
								loading={assigning}
								disabled={assignMode === 'EXTEND' && !canExtend}
								onclick={() => void submitAssign()}
							>
								{assignMode === 'EXTEND' ? detailCopy.submitExtend : detailCopy.submit}
							</AdminButton>
						</div>
					{/if}
				</AdminPanel>
			{/if}

			<AdminTable
				columns={historyColumns}
				loading={false}
				empty={detail.subscriptions.length === 0}
				emptyTitle={detailCopy.historyEmpty}
				caption={detailCopy.historyTitle}
			>
				{#each detail.subscriptions as item (item.id)}
					<tr>
						<td data-label={detailCopy.historyColumns.plan}>{item.planName}</td>
						<td data-label={detailCopy.historyColumns.months} class="num">{item.months}</td>
						<td data-label={detailCopy.historyColumns.price} class="num">
							{formatVnd(item.priceVnd)}
						</td>
						<td data-label={detailCopy.historyColumns.amount} class="num">
							{item.amountVnd === null ? '—' : formatVnd(item.amountVnd)}
						</td>
						<td data-label={detailCopy.historyColumns.status}>
							<AdminStatusBadge
								label={adminSubscriptionStatusLabel[item.status] ?? item.status}
								tone={subscriptionStatusTone(item.status)}
							/>
						</td>
						<td data-label={detailCopy.historyColumns.period}>
							{formatDate(item.startsOn)} – {formatDate(item.expiresOn)}
						</td>
						<td data-label={detailCopy.historyColumns.note}>
							{item.cancelNote || item.note || '—'}
						</td>
						<td data-label={detailCopy.historyColumns.createdAt}>
							{formatDateTime(item.createdAt)}
						</td>
					</tr>
				{/each}
			</AdminTable>
		{/if}
	{:else}
		<div class="admin-page-head">
			<div>
				<h1 class="admin-page-title">{copy.title}</h1>
				<p class="admin-page-sub">{copy.subtitle}</p>
			</div>
		</div>

		<form onsubmit={submitSearch} class="admin-toolbar" style="margin-bottom: 12px">
			<div style="width: min(420px, 80vw)">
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

		<AdminTable
			columns={listColumns}
			loading={loading}
			error={error ? `${copy.loadError}. ${error}` : ''}
			onRetry={() => void loadList()}
			empty={(data?.items.length ?? 0) === 0}
			emptyTitle={copy.empty}
		>
			{#each data?.items ?? [] as item (item.id)}
				<tr>
					<td data-label={copy.columns.household}>
						<button
							type="button"
							class="admin-table-link"
							style="border: 0; background: transparent; padding: 0; cursor: pointer; font: inherit"
							onclick={() => void openDetail(item.id)}
						>
							{item.displayName}
						</button>
					</td>
					<td data-label={copy.columns.email}>{item.email ?? '—'}</td>
					<td data-label={copy.columns.phone}>{item.phone ?? '—'}</td>
					<td data-label={copy.columns.plan}>
						{item.snapshot.plan?.name ?? copy.unactivated}
					</td>
					<td data-label={copy.columns.expiresOn}>
						{item.snapshot.subscription
							? formatDate(item.snapshot.subscription.expiresOn)
							: '—'}
					</td>
					<td data-label={copy.columns.questions} class="num">
						{item.snapshot.usage.QUESTION.used}/{limitLabel(item.snapshot.usage.QUESTION.limit)}
					</td>
					<td data-label={copy.columns.scans} class="num">
						{item.snapshot.usage.SCAN.used}/{limitLabel(item.snapshot.usage.SCAN.limit)}
					</td>
					<td data-label={copy.columns.actions} class="actions">
						<AdminButton variant="secondary" size="sm" onclick={() => void openDetail(item.id)}>
							{copy.openDetail}
						</AdminButton>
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
				void loadList();
			}}
		/>
	{/if}
</div>
