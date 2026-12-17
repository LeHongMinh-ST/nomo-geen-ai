<script lang="ts">
	import { untrack } from 'svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { cn } from '#lib/utils/cn';
	import { farmCopy } from '../constants';
	import type { SeasonalityData, SeasonalityMonth } from '../types';

	interface Props {
		data?: SeasonalityData | null;
		initialMonth?: number;
		loading?: boolean;
		error?: string;
		onRetry?: () => void;
		onselectMonth?: (month: number) => void;
		disabled?: boolean;
		class?: string;
	}

	let {
		data,
		initialMonth,
		loading = false,
		error,
		onRetry,
		onselectMonth,
		disabled = false,
		class: className = ''
	}: Props = $props();

	const copy = farmCopy.weather.seasonality;
	let chosen = $state<number | null>(untrack(() => initialMonth ?? null));
	const sortedMonths = $derived(
		data ? [...data.months].sort((a, b) => a.month - b.month) : []
	);
	const activeMonth = $derived(chosen ?? data?.currentMonth ?? sortedMonths[0]?.month ?? null);
	const active = $derived(
		sortedMonths.find((item) => item.month === activeMonth) ?? undefined
	);

	function monthLabel(month: SeasonalityMonth): string {
		return month.label ?? copy.monthLabel(month.month);
	}

	function selectMonth(month: SeasonalityMonth) {
		if (disabled) return;
		chosen = month.month;
		onselectMonth?.(month.month);
	}

	const groups = $derived.by(() => {
		if (!active) return [] as Array<{ key: string; label: string; items: string[] }>;
		return [
			{ key: 'crops', label: copy.crops, items: active.crops ?? [] },
			{ key: 'livestock', label: copy.livestock, items: active.livestock ?? [] },
			{ key: 'aquaculture', label: copy.aquaculture, items: active.aquaculture ?? [] }
		].filter((group) => group.items.length > 0);
	});
</script>

<section class={cn('flex flex-col gap-3', className)}>
	<header class="flex flex-col gap-0.5">
		<h2 class="type-section m-0 text-ink">{copy.title}</h2>
		{#if data?.regionLabel}
			<span class="flex items-center gap-1 type-caption text-ink-2">
				<Icon name="vi-tri" size={14} strokeWidth={1.75} />
				{copy.region}: {data.regionLabel}
			</span>
		{/if}
		{#if data?.updatedAtLabel}
			<span class="type-caption text-ink-2">{data.updatedAtLabel}</span>
		{/if}
	</header>

	{#if loading}
		<div
			role="status"
			class="flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4"
		>
			<div class="grid grid-cols-4 gap-2">
				{#each Array.from({ length: 8 }, (_, index) => index) as index (index)}
					<Skeleton class="h-11 w-full rounded-pill" />
				{/each}
			</div>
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
		/>
	{:else if !data || sortedMonths.length === 0}
		<EmptyState title={copy.emptyTitle} description={copy.emptyDescription} />
	{:else}
		{#if data.advice}
			<InlineBanner tone="info" description={data.advice} />
		{/if}

		<fieldset class="m-0 flex flex-col gap-2 border-0 p-0" aria-label={copy.selectMonthLabel}>
			<legend class="sr-only">{copy.selectMonthLabel}</legend>
			<div class="grid grid-cols-4 gap-2">
				{#each sortedMonths as month (month.month)}
					{@const selected = month.month === activeMonth}
					<button
						type="button"
						aria-pressed={selected}
						{disabled}
						class={cn(
							'flex min-h-11 flex-col items-center justify-center rounded-pill border px-1 py-1 text-13 leading-4 transition-colors disabled:cursor-not-allowed disabled:opacity-60',
							selected
								? 'border-green-600 bg-green-600 font-semibold text-white'
								: 'border-line bg-white text-ink active:bg-mint-50'
						)}
						onclick={() => selectMonth(month)}
					>
						<span>{monthLabel(month)}</span>
						{#if month.lunarLabel}
							<span class={selected ? 'text-12 text-white' : 'text-12 text-ink-2'}>
								{month.lunarLabel}
							</span>
						{/if}
					</button>
				{/each}
			</div>
		</fieldset>

		{#if active}
			<section
				class="flex flex-col gap-2.5 rounded-card border-[1.5px] border-card-border bg-white p-4"
				aria-label={monthLabel(active)}
			>
				<div class="flex flex-wrap items-baseline gap-2">
					<h3 class="type-card-title m-0 text-ink">{monthLabel(active)}</h3>
					{#if active.lunarLabel}
						<span class="type-caption text-ink-2">{active.lunarLabel}</span>
					{/if}
					{#if active.current}
						<span
							class="rounded-pill border border-mint-200 bg-mint-50 px-2 py-0.5 text-12 font-medium text-green-700"
						>
							{copy.currentMonth}
						</span>
					{/if}
				</div>

				{#if groups.length > 0}
					{#each groups as group (group.key)}
						<div class="flex flex-col gap-1.5">
							<span class="text-14 font-medium text-ink-2">{group.label}</span>
							<ul class="m-0 flex list-none flex-wrap gap-1.5 p-0">
								{#each group.items as item (item)}
									<li
										class="rounded-pill border border-mint-200 bg-mint-50 px-3 py-1 text-14 text-green-700"
									>
										{item}
									</li>
								{/each}
							</ul>
						</div>
					{/each}
				{:else}
					<p class="m-0 type-body text-ink-2">{copy.emptyMonth}</p>
				{/if}

				{#if active.note}
					<p class="m-0 rounded-block border border-line-soft bg-surface-tint p-2.5 type-caption text-ink-2">
						{copy.note}: {active.note}
					</p>
				{/if}
			</section>
		{/if}

		{#if data.sourceLabel}
			<p class="m-0 type-caption text-ink-2">{copy.sourcePrefix}: {data.sourceLabel}</p>
		{/if}
	{/if}
</section>
