<script lang="ts">
	import { onMount } from 'svelte';
	import AdminStatusBadge from '#lib/components/admin/AdminStatusBadge.svelte';
	import AdminTable from '#lib/components/admin/AdminTable.svelte';
	import { apiErrorMessage } from '#lib/kernel/api';
	import type { AdminClient } from '../admin-client';
	import { adminClient } from '../admin-client';
	import {
		adminCopy,
		adminPlanStatusLabel,
		adminRoutes
	} from '../constants';
	import { formatVnd, limitLabel, planStatusTone } from '../format';
	import type { AdminPlan } from '../types';
	import AdminPagination from './AdminPagination.svelte';

	interface Props {
		client?: AdminClient;
	}

	let { client = adminClient }: Props = $props();

	const copy = adminCopy.plans;
	const PAGE_SIZE = 10;
	let plans = $state<AdminPlan[]>([]);
	let loading = $state(true);
	let error = $state('');
	let pageNumber = $state(1);
	const total = $derived(plans.length);
	const visiblePlans = $derived(
		plans.slice((pageNumber - 1) * PAGE_SIZE, pageNumber * PAGE_SIZE)
	);

	async function load(): Promise<void> {
		loading = true;
		error = '';
		try {
			plans = await client.listPlans();
			pageNumber = Math.min(
				pageNumber,
				Math.max(1, Math.ceil(plans.length / PAGE_SIZE))
			);
		} catch (cause) {
			error = apiErrorMessage(cause);
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		void load();
	});

	const columns = [
		{ label: copy.columns.code },
		{ label: copy.columns.name },
		{ label: copy.columns.price, align: 'right' as const },
		{ label: copy.columns.questionLimit, align: 'right' as const },
		{ label: copy.columns.scanLimit, align: 'right' as const },
		{ label: copy.columns.households, align: 'right' as const },
		{ label: copy.columns.status },
		{ label: copy.columns.actions }
	];
</script>

<div class="admin-content">
	<div class="admin-page-head">
		<div>
			<h1 class="admin-page-title">{copy.title}</h1>
			<p class="admin-page-sub">{copy.subtitle}</p>
		</div>
		<div class="admin-actions-row">
			<a class="admin-btn admin-btn-primary" href={adminRoutes.newPlan}>{copy.add}</a>
		</div>
	</div>

	<AdminTable
		{columns}
		{loading}
		error={error ? `${copy.loadError}. ${error}` : ''}
		onRetry={() => void load()}
		empty={plans.length === 0}
		emptyTitle={copy.empty}
	>
		{#each visiblePlans as plan (plan.id)}
			<tr>
				<td data-label={copy.columns.code}><span class="admin-mono">{plan.code}</span></td>
				<td data-label={copy.columns.name}>{plan.name}</td>
				<td data-label={copy.columns.price} class="num">
					{formatVnd(plan.monthlyPriceVnd)}
				</td>
				<td data-label={copy.columns.questionLimit} class="num">
					{limitLabel(plan.questionLimit)}
				</td>
				<td data-label={copy.columns.scanLimit} class="num">
					{limitLabel(plan.scanLimit)}
				</td>
				<td data-label={copy.columns.households} class="num">
					{#if (plan.householdCount ?? 0) > 0}
						<a href={adminRoutes.subscriptionsByPlan(plan.id)} class="admin-table-link">
							{plan.householdCount}
						</a>
					{:else}
						0
					{/if}
				</td>
				<td data-label={copy.columns.status}>
					<AdminStatusBadge
						label={adminPlanStatusLabel[plan.status] ?? plan.status}
						tone={planStatusTone(plan.status)}
					/>
				</td>
				<td data-label={copy.columns.actions} class="actions">
					<a class="admin-btn admin-btn-secondary admin-btn-sm" href={adminRoutes.plan(plan.id)}>
						{adminCopy.common.edit}
					</a>
				</td>
			</tr>
		{/each}
	</AdminTable>

	<AdminPagination
		page={pageNumber}
		{total}
		limit={PAGE_SIZE}
		{loading}
		onPageChange={(next) => (pageNumber = next)}
	/>
</div>
