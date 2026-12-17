<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { cn } from '#lib/utils/cn';
	import { cameraCopy } from '../constants';
	import type { DiagnosisPossibility } from '../types';

	interface Props {
		items?: DiagnosisPossibility[];
		title?: string;
		emptyText?: string;
		excludeName?: string;
		onSelect?: (item: DiagnosisPossibility) => void;
		class?: string;
	}

	let {
		items = [],
		title = cameraCopy.diagnosis.possibilitiesTitle,
		emptyText = cameraCopy.diagnosis.possibilitiesEmpty,
		excludeName,
		onSelect,
		class: className = ''
	}: Props = $props();

	const visibleItems = $derived(
		items.filter((item) => item.name.trim() && item.name !== excludeName)
	);

	function confidence(value: number): number {
		const clamped = Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0;
		return Math.round(clamped);
	}
</script>

<div class={cn('flex flex-col gap-2', className)}>
	<h4 class="m-0 text-15 font-semibold text-ink">{title}</h4>
	{#if visibleItems.length}
		<ul class="m-0 flex list-none flex-col gap-2 p-0">
			{#each visibleItems as item (`${item.id ?? item.name}-${item.confidence}`)}
				<li>
					{#if onSelect}
						<button
							type="button"
							class="flex min-h-12 w-full items-center justify-between gap-3 rounded-block border border-line-soft bg-surface-tint px-3 py-2 text-left"
							onclick={() => onSelect?.(item)}
						>
							<span class="flex min-w-0 flex-1 flex-col gap-0.5">
								<span class="text-15 font-medium text-ink">{item.name}</span>
								{#if item.scientificName}
									<span class="type-caption italic text-ink-2">{item.scientificName}</span>
								{/if}
								{#if item.note}
									<span class="type-caption text-ink-2">{item.note}</span>
								{/if}
							</span>
							<span class="shrink-0 rounded-md bg-blue-50 px-2 py-0.5 text-12 font-medium text-blue-600">
								{cameraCopy.diagnosis.possibilityConfidence(confidence(item.confidence))}
							</span>
							<Icon name="chevron-right" size={18} strokeWidth={1.75} class="shrink-0 text-ink-2" />
						</button>
					{:else}
						<div
							class="flex min-h-12 items-center justify-between gap-3 rounded-block border border-line-soft bg-surface-tint px-3 py-2"
						>
							<span class="flex min-w-0 flex-1 flex-col gap-0.5">
								<span class="text-15 font-medium text-ink">{item.name}</span>
								{#if item.scientificName}
									<span class="type-caption italic text-ink-2">{item.scientificName}</span>
								{/if}
								{#if item.note}
									<span class="type-caption text-ink-2">{item.note}</span>
								{/if}
							</span>
							<span class="shrink-0 rounded-md bg-blue-50 px-2 py-0.5 text-12 font-medium text-blue-600">
								{cameraCopy.diagnosis.possibilityConfidence(confidence(item.confidence))}
							</span>
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<p class="m-0 type-caption text-ink-2">{emptyText}</p>
	{/if}
</div>
