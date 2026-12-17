<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { SafetyStatusBadge } from '#lib/features/safety';
	import { cn } from '#lib/utils/cn';
	import { farmCopy, formatFarmNumber } from '../constants';
	import type { HerdData } from '../types';

	interface Props {
		herd?: HerdData | null;
		loading?: boolean;
		error?: string;
		onRetry?: () => void;
		onOpen?: (herd: HerdData) => void;
		onRecordMovement?: (herd: HerdData) => void;
		onAdd?: () => void;
		disabled?: boolean;
		class?: string;
	}

	let {
		herd,
		loading = false,
		error,
		onRetry,
		onOpen,
		onRecordMovement,
		onAdd,
		disabled = false,
		class: className = ''
	}: Props = $props();

	const copy = farmCopy.herd;
	const countText = $derived(
		herd?.count !== undefined
			? copy.countLabel(
					formatFarmNumber(herd.count),
					herd.countUnit ?? copy.defaultCountUnit
				)
			: undefined
	);
	const stats = $derived.by(() => {
		const items: Array<{ label: string; value: string }> = [];
		if (!herd) return items;
		if (herd.ageLabel) items.push({ label: copy.age, value: herd.ageLabel });
		if (herd.avgWeightLabel) items.push({ label: copy.avgWeight, value: herd.avgWeightLabel });
		if (herd.eggsPerDayLabel) {
			items.push({ label: copy.eggsPerDay, value: herd.eggsPerDayLabel });
		}
		if (herd.feedPerDayLabel) {
			items.push({ label: copy.feedPerDay, value: herd.feedPerDayLabel });
		}
		if (herd.feedStockLabel) {
			items.push({ label: copy.feedStock, value: herd.feedStockLabel });
		}
		return items;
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
		<div class="flex items-center gap-3">
			<Skeleton class="size-14 shrink-0 rounded-block" />
			<div class="flex flex-1 flex-col gap-2">
				<Skeleton class="h-5 w-1/2" />
				<Skeleton class="h-4 w-1/3" />
			</div>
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
		class={className}
	/>
{:else if !herd}
	<EmptyState
		title={copy.emptyTitle}
		description={copy.emptyDescription}
		actionLabel={onAdd ? copy.addHerd : undefined}
		onAction={onAdd}
		class={className}
	/>
{:else}
	<section
		class={cn(
			'flex flex-col gap-3 rounded-card border-[1.5px] border-card-border-soft bg-white p-4 text-ink',
			className
		)}
	>
		<header class="flex items-start gap-3">
			<span
				class="flex size-14 shrink-0 items-center justify-center rounded-block bg-animal-bg-chicken text-green-700"
			>
				<Icon name="ga" size={32} strokeWidth={1.75} />
			</span>
			<div class="flex min-w-0 flex-1 flex-col gap-0.5">
				<span class="flex flex-wrap items-center gap-2">
					<h2 class="type-card-title m-0 text-ink">{herd.name}</h2>
					{#if herd.speciesLabel || herd.purposeLabel}
						<span class="type-caption text-ink-2">
							{[herd.speciesLabel, herd.purposeLabel].filter(Boolean).join(' · ')}
						</span>
					{/if}
				</span>
				{#if herd.breakdownLabel}
					<span class="type-caption text-ink-2">{herd.breakdownLabel}</span>
				{/if}
				{#if herd.healthLabel}
					<span class="flex items-center gap-1 type-caption text-ink-2">
						<Icon name="an-toan" size={14} strokeWidth={1.75} class="text-green-700" />
						{copy.health}: <span class="font-medium text-ink">{herd.healthLabel}</span>
					</span>
				{/if}
			</div>
			{#if countText}
				<span class="shrink-0 text-right">
					<span class="block text-20 leading-7 font-semibold text-ink">{countText}</span>
				</span>
			{/if}
		</header>

		{#if stats.length > 0}
			<dl
				class="m-0 grid grid-cols-3 gap-2 rounded-block border border-line-soft bg-surface-tint p-3"
			>
				{#each stats as stat (stat.label)}
					<div class="flex min-w-0 flex-col gap-0.5">
						<dt class="type-caption text-ink-2">{stat.label}</dt>
						<dd class="m-0 text-15 leading-5 font-semibold text-ink">{stat.value}</dd>
					</div>
				{/each}
			</dl>
		{/if}

		{#if herd.withdrawalStatus}
			<div
				class="flex flex-wrap items-center gap-2 rounded-block border border-line-soft bg-white p-3"
			>
				<span class="type-caption font-medium text-ink-2">{copy.withdrawalLabel}</span>
				<SafetyStatusBadge
					status={herd.withdrawalStatus}
					label={herd.withdrawalLabel}
					compact
				/>
				{#if herd.withdrawalUntilLabel}
					<span class="type-caption text-ink-2">
						{copy.withdrawalUntil(herd.withdrawalUntilLabel)}
					</span>
				{/if}
			</div>
		{/if}

		{#if herd.note}
			<p class="m-0 type-caption text-ink-2">{herd.note}</p>
		{/if}

		<div class="flex flex-col gap-2">
			{#if onRecordMovement}
				<Button
					variant="tonal-green"
					size="m"
					full
					disabled={disabled}
					onclick={() => onRecordMovement(herd)}
				>
					<Icon name="plus" size={18} strokeWidth={2} />
					{copy.recordMovement}
				</Button>
			{/if}
			{#if onOpen}
				<Button
					variant="tonal-green"
					size="m"
					full
					disabled={disabled}
					onclick={() => onOpen(herd)}
				>
					{copy.openLog}
				</Button>
			{/if}
		</div>
	</section>
{/if}
