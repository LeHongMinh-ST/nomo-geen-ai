<script lang="ts">
	import { onMount } from 'svelte';
	import AdminButton from '#lib/components/admin/AdminButton.svelte';
	import AdminCheckbox from '#lib/components/admin/AdminCheckbox.svelte';
	import AdminDialog from '#lib/components/admin/AdminDialog.svelte';
	import AdminInput from '#lib/components/admin/AdminInput.svelte';
	import AdminPanel from '#lib/components/admin/AdminPanel.svelte';
	import AdminSelect from '#lib/components/admin/AdminSelect.svelte';
	import AdminTextarea from '#lib/components/admin/AdminTextarea.svelte';
	import { apiErrorMessage } from '#lib/kernel/api';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { type AdminClient, adminClient } from '../admin-client';
	import { adminCopy, adminRoutes } from '../constants';
	import type { AdminPlan, AdminPlanStatus } from '../types';

	interface Props {
		planId?: string;
		client?: AdminClient;
	}

	let { planId, client = adminClient }: Props = $props();
	const copy = adminCopy.plans.form;
	const isEdit = $derived(Boolean(planId));

	const STATUS_OPTIONS = [
		{ value: 'DRAFT', label: adminCopy.plans.status.DRAFT },
		{ value: 'ACTIVE', label: adminCopy.plans.status.ACTIVE },
		{ value: 'RETIRED', label: adminCopy.plans.status.RETIRED }
	];

	let loading = $state(true);
	let loadError = $state('');
	let plan = $state<AdminPlan | null>(null);
	let code = $state('');
	let name = $state('');
	let description = $state('');
	let price = $state('');
	let questionLimit = $state('');
	let scanLimit = $state('');
	let questionUnlimited = $state(false);
	let scanUnlimited = $state(false);
	let status = $state<AdminPlanStatus>('DRAFT');
	let errors = $state<Record<string, string>>({});
	let formError = $state('');
	let submitting = $state(false);
	let statusSaving = $state(false);
	let statusDialogOpen = $state(false);
	let successMessage = $state('');

	const isFree = $derived(plan?.code === 'FREE');

	async function load(): Promise<void> {
		loading = true;
		loadError = '';
		try {
			if (!planId) {
				code = '';
				name = '';
				description = '';
				price = '';
				questionLimit = '0';
				scanLimit = '0';
				questionUnlimited = false;
				scanUnlimited = false;
				status = 'DRAFT';
				plan = null;
				return;
			}
			const plans = await client.listPlans();
			const found = plans.find((item) => item.id === planId) ?? null;
			if (!found) {
				loadError = copy.notFound;
				return;
			}
			plan = found;
			code = found.code;
			name = found.name;
			description = found.description ?? '';
			price = String(found.monthlyPriceVnd);
			questionUnlimited = found.questionLimit === null;
			scanUnlimited = found.scanLimit === null;
			questionLimit = found.questionLimit === null ? '' : String(found.questionLimit);
			scanLimit = found.scanLimit === null ? '' : String(found.scanLimit);
			status = found.status;
		} catch (cause) {
			loadError = apiErrorMessage(cause);
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		void load();
	});

	function validate(): boolean {
		const next: Record<string, string> = {};
		if (!isEdit && !/^[A-Z0-9][A-Z0-9-]{1,29}$/.test(code.trim().toUpperCase())) {
			next.code = 'Mã gói gồm 2–30 ký tự chữ in hoa, số hoặc dấu gạch.';
		}
		if (!name.trim() || name.trim().length > 80) {
			next.name = 'Tên gói không được rỗng và tối đa 80 ký tự.';
		}
		const priceValue = Number(price);
		if (!Number.isInteger(priceValue) || priceValue < 0) {
			next.price = 'Giá phải là số nguyên không âm.';
		}
		if (!questionUnlimited) {
			const value = Number(questionLimit);
			if (!Number.isInteger(value) || value < 0) {
				next.questionLimit = 'Hạn mức phải là số nguyên không âm.';
			}
		}
		if (!scanUnlimited) {
			const value = Number(scanLimit);
			if (!Number.isInteger(value) || value < 0) {
				next.scanLimit = 'Hạn mức phải là số nguyên không âm.';
			}
		}
		errors = next;
		return Object.keys(next).length === 0;
	}

	async function submit(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		if (submitting || !validate()) return;
		submitting = true;
		formError = '';
		successMessage = '';
		const payload = {
			name: name.trim(),
			description: description.trim() ? description.trim() : null,
			monthlyPriceVnd: isFree ? 0 : Number(price),
			questionLimit: questionUnlimited ? null : Number(questionLimit),
			scanLimit: scanUnlimited ? null : Number(scanLimit),
			status: isFree ? 'ACTIVE' : status
		} satisfies Partial<AdminPlan>;
		try {
			if (planId) {
				await client.updatePlan(planId, payload);
			} else {
				await client.createPlan({
					code: code.trim().toUpperCase(),
					...payload,
					status: payload.status ?? 'DRAFT'
				});
			}
			await goto(resolve(adminRoutes.plans));
		} catch (cause) {
			formError = apiErrorMessage(cause);
		} finally {
			submitting = false;
		}
	}

	async function toggleSelling(): Promise<void> {
		if (!plan || statusSaving || isFree) return;
		const nextStatus: AdminPlanStatus = plan.status === 'ACTIVE' ? 'RETIRED' : 'ACTIVE';
		statusSaving = true;
		formError = '';
		successMessage = '';
		try {
			const updated = await client.updatePlan(plan.id, { status: nextStatus });
			plan = { ...plan, ...updated };
			status = updated.status ?? nextStatus;
			statusDialogOpen = false;
			successMessage =
				nextStatus === 'ACTIVE'
					? adminCopy.plans.status.ACTIVE
					: adminCopy.plans.status.RETIRED;
		} catch (cause) {
			formError = apiErrorMessage(cause);
			statusDialogOpen = false;
		} finally {
			statusSaving = false;
		}
	}
</script>

<div class="admin-content">
	<div class="admin-page-head">
		<div>
			<h1 class="admin-page-title">{isEdit ? copy.editTitle : copy.createTitle}</h1>
			{#if plan}
				<p class="admin-page-sub">
					{plan.code}<span aria-hidden="true"> · </span>
					{adminCopy.plans.status[plan.status]}
				</p>
			{/if}
		</div>
		<div class="admin-actions-row">
			<a class="admin-btn admin-btn-secondary" href={adminRoutes.plans}>Quay lại danh sách</a>
			{#if plan && !isFree}
				<AdminButton
					variant={plan.status === 'ACTIVE' ? 'danger' : 'secondary'}
					onclick={() => (statusDialogOpen = true)}
				>
					{plan.status === 'ACTIVE' ? copy.stopSelling : copy.startSelling}
				</AdminButton>
			{/if}
		</div>
	</div>

	{#if loading}
		<AdminPanel><p class="admin-muted" role="status">Đang tải dữ liệu…</p></AdminPanel>
	{:else if loadError}
		<AdminPanel>
			<div class="admin-table-error" role="alert">
				<p style="margin: 0 0 10px">{loadError}</p>
				<AdminButton variant="secondary" size="sm" onclick={() => void load()}>
					{adminCopy.common.retry}
				</AdminButton>
			</div>
		</AdminPanel>
	{:else}
		{#if formError}
			<div class="admin-notice admin-notice-danger" role="alert">{formError}</div>
		{/if}
		{#if successMessage}
			<div class="admin-notice admin-notice-info" role="status">{successMessage}</div>
		{/if}
		{#if isFree}
			<div class="admin-notice admin-notice-info">{copy.freeLocked}</div>
		{/if}
		{#if plan && (plan.householdCount ?? 0) > 0}
			<div class="admin-notice admin-notice-warning">
				{copy.householdsAffected(plan.householdCount ?? 0)}
			</div>
		{/if}
		<AdminPanel>
			<form onsubmit={(event) => void submit(event)} novalidate>
				<div class="admin-form-grid">
					<AdminInput
						label={copy.code}
						bind:value={code}
						disabled={isEdit}
						hint={isEdit ? copy.codeHint : undefined}
						error={errors.code}
						required={!isEdit}
					/>
					<AdminInput
						label={copy.name}
						bind:value={name}
						error={errors.name}
						required
					/>
					<div class="admin-span-2">
						<AdminTextarea
							label={copy.description}
							bind:value={description}
							rows={3}
						/>
					</div>
					<AdminInput
						label={copy.price}
						type="number"
						min="0"
						step="1"
						bind:value={price}
						disabled={isFree}
						error={errors.price}
						required
					/>
					<AdminSelect
						label={copy.status}
						bind:value={status}
						options={STATUS_OPTIONS}
						disabled={isFree}
					/>
					<div class="admin-field">
						<span class="admin-field-label">{copy.questionLimit}</span>
						<AdminInput
							type="number"
							min="0"
							step="1"
							bind:value={questionLimit}
							disabled={questionUnlimited}
							error={errors.questionLimit}
							aria-label={copy.questionLimit}
						/>
						<AdminCheckbox
							label={adminCopy.common.unlimited}
							bind:checked={questionUnlimited}
						/>
					</div>
					<div class="admin-field">
						<span class="admin-field-label">{copy.scanLimit}</span>
						<AdminInput
							type="number"
							min="0"
							step="1"
							bind:value={scanLimit}
							disabled={scanUnlimited}
							error={errors.scanLimit}
							aria-label={copy.scanLimit}
						/>
						<AdminCheckbox label={adminCopy.common.unlimited} bind:checked={scanUnlimited} />
					</div>
				</div>
				<div class="admin-actions-row" style="margin-top: 16px">
					<AdminButton type="submit" variant="primary" loading={submitting}>
						{submitting ? adminCopy.common.saving : adminCopy.common.save}
					</AdminButton>
				</div>
			</form>
		</AdminPanel>
	{/if}

	<AdminDialog
		open={statusDialogOpen}
		title={plan?.status === 'ACTIVE' ? copy.stopTitle : copy.startTitle}
		description={plan?.status === 'ACTIVE' ? copy.stopDescription : copy.startDescription}
		onClose={() => (statusDialogOpen = false)}
	>
		<div class="admin-dialog-actions">
			<AdminButton variant="secondary" onclick={() => (statusDialogOpen = false)}>
				{adminCopy.common.cancel}
			</AdminButton>
			<AdminButton
				variant={plan?.status === 'ACTIVE' ? 'danger' : 'primary'}
				loading={statusSaving}
				onclick={() => void toggleSelling()}
			>
				{plan?.status === 'ACTIVE' ? copy.stopSelling : copy.startSelling}
			</AdminButton>
		</div>
	</AdminDialog>
</div>
