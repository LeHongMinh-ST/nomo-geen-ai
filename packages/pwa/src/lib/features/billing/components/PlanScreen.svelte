<script lang="ts">
	import { onMount } from 'svelte';
	import {
		Card,
		EmptyState,
		ErrorState,
		InlineBanner,
		PageHeader,
		ProgressBar
	} from '#lib/components';
	import type {
		ApiClient,
		BillingMeResponse,
		BillingPlanOption,
		BillingPlansResponse,
		QuotaState
	} from '#lib/kernel/api';
	import { api, apiErrorMessage } from '#lib/kernel/api';
	import { supportHotline } from '#lib/kernel/support';
	import {
		billingRoutes,
		billingCopy as copy,
		formatDateLabel,
		formatVnd
	} from '../constants';

	interface Props {
		client?: ApiClient;
	}

	let { client = api }: Props = $props();

	let loading = $state(true);
	let loadError = $state('');
	let me = $state<BillingMeResponse | null>(null);
	let planData = $state<BillingPlansResponse | null>(null);
	const plans = $derived<BillingPlanOption[]>(planData?.plans ?? []);

	function quotaUsedPercent(state: QuotaState): number {
		if (!state.limit || state.limit <= 0) return 0;
		return Math.min(100, Math.round((state.used / state.limit) * 100));
	}

	function limitText(limit: number | null | undefined): string {
		return limit === null || limit === undefined ? copy.unlimited : String(limit);
	}

	async function load(): Promise<void> {
		loading = true;
		loadError = '';
		try {
			const [nextMe, nextPlans] = await Promise.all([
				client.getBillingMe(),
				client.getBillingPlans()
			]);
			me = nextMe;
			planData = nextPlans;
		} catch (error) {
			loadError = apiErrorMessage(error);
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		void load();
	});
</script>

<svelte:head>
	<title>{copy.metaTitle}</title>
	<meta name="description" content={copy.metaDescription} />
</svelte:head>

<div class="app-frame flex min-h-dvh flex-col bg-surface-board">
	<PageHeader title={copy.headerTitle} backHref={billingRoutes.farm} />

	<main class="safe-pb-page flex flex-1 flex-col gap-4 px-4 pt-4">
		{#if loading}
			<p role="status" class="m-0 text-15 text-ink-2">{copy.loading}</p>
		{:else if loadError}
			<ErrorState
				title={copy.loadErrorTitle}
				description={loadError}
				actionLabel={copy.retry}
				onAction={() => void load()}
			/>
		{:else if me}
			<Card tone="default">
				<section class="flex flex-col gap-2">
					<span class="text-13 font-medium uppercase tracking-wide text-ink-2">
						{copy.currentTitle}
					</span>
					<h2 class="m-0 text-20 leading-7 font-semibold text-ink">{me.plan.name}</h2>
					{#if me.subscription}
						<p class="m-0 text-15 text-ink-2">
							{copy.expiresOn(formatDateLabel(me.subscription.expiresOn))}
						</p>
					{:else}
						<p class="m-0 text-15 text-ink-2">{copy.freePlan}</p>
					{/if}
					{#if me.paidThrough}
						<p class="m-0 text-15 font-medium text-green-700">
							{copy.paidThrough(formatDateLabel(me.paidThrough))}
						</p>
					{/if}
				</section>
			</Card>

			{#if me.enforced}
				<Card tone="default">
					<section class="flex flex-col gap-4">
						<h2 class="m-0 text-17 font-semibold text-ink">{copy.usageTitle}</h2>
						{#each [
							{ label: copy.questionUsage, state: me.usage.QUESTION },
							{ label: copy.scanUsage, state: me.usage.SCAN }
						] as item (item.state.kind)}
							<div class="flex flex-col gap-1.5">
								<div class="flex items-center justify-between gap-2">
									<span class="text-15 font-medium text-ink">{item.label}</span>
									<span class="text-15 text-ink-2">
										{copy.usageValue(item.state.used, item.state.limit)}
									</span>
								</div>
								{#if item.state.limit !== null && item.state.limit > 0}
									<ProgressBar
										value={quotaUsedPercent(item.state)}
										label={item.label}
										size="sm"
										tone={quotaUsedPercent(item.state) >= 90 ? 'red' : 'green'}
									/>
								{/if}
								{#if item.state.resetsOn}
									<span class="text-13 text-ink-2">
										{copy.resetsOn(formatDateLabel(item.state.resetsOn))}
									</span>
								{/if}
							</div>
						{/each}
					</section>
				</Card>
			{/if}

			<Card tone="default">
				<section class="flex flex-col gap-4">
					<h2 class="m-0 text-17 font-semibold text-ink">{copy.plansTitle}</h2>
					{#if plans.length > 0}
						<div class="flex flex-col gap-2">
							{#each plans as plan (plan.id)}
								<div class="flex flex-col gap-1 rounded-card border border-card-border p-3.5">
									<div class="flex items-start justify-between gap-3">
										<h3 class="m-0 text-16 font-semibold text-ink">{plan.name}</h3>
										<span class="shrink-0 text-15 font-semibold text-ink">
											{copy.pricePerMonth(formatVnd(plan.monthlyPriceVnd))}
										</span>
									</div>
									<p class="m-0 text-14 text-ink-2">
										{copy.planLimits(
											limitText(plan.questionLimit),
											limitText(plan.scanLimit)
										)}
									</p>
									{#if plan.description}
										<p class="m-0 text-14 text-ink-2">{plan.description}</p>
									{/if}
								</div>
							{/each}
						</div>
					{:else}
						<EmptyState
							title={copy.noPlansTitle}
							description={copy.noPlansDescription(supportHotline.number)}
						/>
					{/if}

					<InlineBanner
						tone="info"
						title={copy.contactTitle}
						description={copy.contactDescription(supportHotline.number)}
					/>
				</section>
			</Card>
		{/if}
	</main>
</div>
