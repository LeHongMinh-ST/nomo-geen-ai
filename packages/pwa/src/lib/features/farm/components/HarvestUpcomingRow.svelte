<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { SafetyStatusBadge } from '#lib/features/safety';
	import { cn } from '#lib/utils/cn';
	import { farmCopy } from '../constants';
	import type { HarvestUpcomingItem } from '../types';

	interface Props {
		item: HarvestUpcomingItem;
		onselect?: (item: HarvestUpcomingItem) => void;
		disabled?: boolean;
		class?: string;
	}

	let { item, onselect, disabled = false, class: className = '' }: Props = $props();

	const copy = farmCopy.harvest;
	const icon = $derived(item.icon ?? copy.kindIcons[item.kind]);
	const kindLabel = $derived(copy.kindLabels[item.kind]);
	const metrics = $derived((item.metrics ?? []).slice(0, 2));
</script>

{#snippet content()}
	<span
		class="flex size-11 shrink-0 items-center justify-center rounded-icon-tile-sm border border-divider bg-mint-50 text-green-700"
	>
		<Icon name={icon} size={21} strokeWidth={1.75} />
	</span>
	<span class="flex min-w-0 flex-1 flex-col gap-1">
		<span class="flex flex-wrap items-center gap-x-2 gap-y-0.5">
			<span class="text-16 font-medium text-ink">{item.name}</span>
			<span class="type-caption text-ink-2">{kindLabel}</span>
		</span>
		{#if item.subtitle}
			<span class="type-caption text-ink-2">{item.subtitle}</span>
		{/if}
		<span class="flex flex-wrap items-center gap-1.5">
			<SafetyStatusBadge status={item.status} label={item.statusLabel} compact />
		</span>
		{#if item.safeAt}
			<span class="type-caption text-ink-2">{copy.safeAt(item.safeAt)}</span>
		{/if}
		{#if metrics.length > 0}
			<span class="mt-1 grid grid-cols-2 gap-2">
				{#each metrics as metric (metric.label)}
					<span class="flex flex-col rounded-block-sm border border-line-soft bg-surface-tint px-2.5 py-1.5">
						<span class="type-caption text-ink-2">{metric.label}</span>
						<span class="text-15 font-semibold text-ink">{metric.value}</span>
					</span>
				{/each}
			</span>
		{/if}
		{#if item.note}
			<span class="type-caption text-ink-2">{item.note}</span>
		{/if}
	</span>
	{#if onselect}
		<Icon name="chevron-right" size={18} strokeWidth={1.75} class="mt-2 shrink-0 text-ink-2" />
	{/if}
{/snippet}

{#if onselect}
	<button
		type="button"
		{disabled}
		class={cn(
			'flex min-h-16 w-full items-start gap-3 rounded-block border-[1.5px] border-card-border bg-white p-3 text-left transition-colors active:bg-surface-fill disabled:cursor-not-allowed disabled:opacity-60',
			className
		)}
		onclick={() => {
			if (disabled) return;
			onselect(item);
		}}
	>
		{@render content()}
	</button>
{:else}
	<div
		class={cn(
			'flex min-h-16 items-start gap-3 rounded-block border-[1.5px] border-card-border bg-white p-3 text-left',
			className
		)}
	>
		{@render content()}
	</div>
{/if}
