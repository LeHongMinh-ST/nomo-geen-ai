<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { cn } from '#lib/utils/cn';
	import { safetyCopy } from '../constants';
	import type { FoodSafetyItem } from '../types';
	import SafetyStatusBadge from './SafetyStatusBadge.svelte';

	interface Props {
		item: FoodSafetyItem;
		onselect?: (item: FoodSafetyItem) => void;
		disabled?: boolean;
		class?: string;
	}

	let { item, onselect, disabled = false, class: className = '' }: Props = $props();

	const metaText = $derived(
		[item.detail, item.safeAt ? `${safetyCopy.safetyWindow.fields.safeAt}: ${item.safeAt}` : undefined]
			.filter(Boolean)
			.join(' · ')
	);
</script>

{#snippet rowContent()}
	<span
		class={cn(
			'flex size-11 shrink-0 items-center justify-center rounded-icon-tile-sm border border-divider bg-mint-50 text-green-700'
		)}
	>
		<Icon name={item.icon ?? 'an-toan'} size={21} strokeWidth={1.75} />
	</span>
	<span class="flex min-w-0 flex-1 flex-col gap-1">
		<span class="flex flex-wrap items-center gap-x-2 gap-y-1">
			<span class="text-16 font-medium text-ink">{item.name}</span>
			{#if item.subtitle}
				<span class="type-caption text-ink-2">{item.subtitle}</span>
			{/if}
		</span>
		<SafetyStatusBadge status={item.status} compact />
		{#if item.productName || item.activeIngredient}
			<span class="type-caption text-ink-2">
				{[item.productName, item.activeIngredient].filter(Boolean).join(' · ')}
			</span>
		{/if}
		{#if metaText}
			<span class="type-caption text-ink-2">{metaText}</span>
		{/if}
	</span>
	{#if onselect}
		<Icon name="chevron-right" size={18} strokeWidth={1.75} class="mt-2 shrink-0 text-ink-2" />
	{/if}
{/snippet}

{#if onselect}
	<button
		type="button"
		data-status={item.status}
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
		{@render rowContent()}
	</button>
{:else}
	<div
		data-status={item.status}
		class={cn(
			'flex min-h-16 items-start gap-3 rounded-block border-[1.5px] border-card-border bg-white p-3 text-left',
			className
		)}
	>
		{@render rowContent()}
	</div>
{/if}
