<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { cn } from '#lib/utils/cn';
	import { farmCopy } from '../constants';
	import type { FeedPlanData } from '../types';

	interface Props {
		plan?: FeedPlanData | null;
		herdName?: string;
		loading?: boolean;
		error?: string;
		onRetry?: () => void;
		onRecordFeed?: () => void;
		onAdjust?: () => void;
		disabled?: boolean;
		class?: string;
	}

	let {
		plan,
		herdName,
		loading = false,
		error,
		onRetry,
		onRecordFeed,
		onAdjust,
		disabled = false,
		class: className = ''
	}: Props = $props();

	const copy = farmCopy.herd.feed;
	const statusTone = $derived(
		plan?.status === 'out' ? 'danger' : plan?.status === 'low' ? 'warn' : 'safe'
	);
	const statusLabel = $derived(
		plan?.status
			? (plan.statusLabel ?? (plan.status !== 'empty' ? copy.statusLabels[plan.status] : undefined))
			: undefined
	);
	const rows = $derived.by(() => {
		if (!plan) return [] as Array<{ label: string; value: string }>;
		const result: Array<{ label: string; value: string }> = [];
		if (plan.amountPerDayLabel)
			result.push({ label: copy.amountPerDay, value: plan.amountPerDayLabel });
		if (plan.stockLabel) result.push({ label: copy.stock, value: plan.stockLabel });
		if (plan.daysLeft !== undefined)
			result.push({ label: copy.daysLeft, value: copy.daysLeftValue(plan.daysLeft) });
		if (plan.mealsPerDay !== undefined || (plan.mealTimes && plan.mealTimes.length > 0)) {
			result.push({
				label: copy.meals,
				value: copy.mealsValue(plan.mealsPerDay, plan.mealTimes)
			});
		}
		return result;
	});
</script>

{#if loading}
	<div
		role="status"
		class={cn(
			'flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4',
			className
		)}
	>
		<Skeleton class="h-5 w-1/2" />
		<Skeleton class="h-16 w-full rounded-block" />
		<p class="m-0 type-caption text-ink-2">{copy.loading}</p>
	</div>
{:else if error}
	<InlineBanner
		tone="danger"
		title={copy.errorTitle}
		description={error || copy.errorDetail}
		actionLabel={onRetry ? farmCopy.common.retry : undefined}
		onAction={onRetry}
		class={className}
	/>
{:else if !plan || plan.status === 'empty'}
	<EmptyState title={copy.emptyTitle} description={copy.emptyDescription} class={className} />
{:else}
	<section
		class={cn(
			'flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4 text-ink',
			className
		)}
	>
		<header class="flex items-start gap-3">
			<span
				class="flex size-11 shrink-0 items-center justify-center rounded-icon-tile-sm border border-divider bg-mint-50 text-green-700"
			>
				<Icon name="thuc-an" size={22} strokeWidth={1.75} />
			</span>
			<div class="flex min-w-0 flex-1 flex-col gap-0.5">
				<span class="type-caption text-ink-2">{herdName ?? copy.title}</span>
				<h2 class="type-card-title m-0 text-ink">{plan.feedName ?? copy.feedName}</h2>
			</div>
			{#if plan.status && statusLabel}
				<Badge tone={statusTone} compact>{statusLabel}</Badge>
			{/if}
		</header>

		{#if rows.length > 0}
			<dl class="m-0 grid grid-cols-2 gap-2 rounded-block border border-line-soft bg-surface-tint p-3">
				{#each rows as row (row.label)}
					<div class="flex min-w-0 flex-col gap-0.5">
						<dt class="type-caption text-ink-2">{row.label}</dt>
						<dd class="m-0 text-15 leading-5 font-semibold text-ink">{row.value}</dd>
					</div>
				{/each}
			</dl>
		{/if}

		{#if plan.note}
			<p class="m-0 type-caption text-ink-2">{plan.note}</p>
		{/if}

		<div class="flex flex-col gap-2">
			{#if onRecordFeed}
				<Button variant="primary" size="l" full disabled={disabled} onclick={onRecordFeed}>
					{copy.recordFeed}
				</Button>
			{/if}
			{#if onAdjust}
				<Button variant="tonal-green" size="m" full disabled={disabled} onclick={onAdjust}>
					{copy.adjustFeed}
				</Button>
			{/if}
		</div>
	</section>
{/if}
