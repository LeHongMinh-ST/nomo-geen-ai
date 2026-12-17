<script lang="ts">
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { cn } from '#lib/utils/cn';
	import { farmCopy } from '../constants';
	import type { GrowthStage } from '../types';

	interface Props {
		stages: GrowthStage[];
		stageIndex?: number;
		currentLabel?: string;
		ageLabel?: string;
		emptyText?: string;
		loading?: boolean;
		class?: string;
	}

	let {
		stages,
		stageIndex,
		currentLabel,
		ageLabel,
		emptyText,
		loading = false,
		class: className = ''
	}: Props = $props();

	const copy = farmCopy.production;
	const activeIndex = $derived(
		typeof stageIndex === 'number' && stages.length > 0
			? Math.min(stages.length - 1, Math.max(0, stageIndex))
			: -1
	);
	const activeStage = $derived(activeIndex >= 0 ? stages[activeIndex] : undefined);
	const headline = $derived(currentLabel ?? activeStage?.label);
</script>

<div class={cn('flex flex-col gap-2', className)}>
	{#if loading}
		<div role="status" class="flex flex-col gap-1.5">
			<Skeleton class="h-2.5 w-full rounded-pill" />
			<p class="m-0 type-caption text-ink-2">{farmCopy.common.loading}</p>
		</div>
	{:else if stages.length === 0}
		<p class="m-0 type-caption text-ink-2">
			{currentLabel ? `${copy.stage}: ${currentLabel}` : (emptyText ?? copy.stageEmpty)}
		</p>
	{:else}
		<div class="flex flex-wrap items-baseline justify-between gap-2">
			<span class="text-14 font-medium text-ink">
				{headline ? `${copy.stage}: ${headline}` : copy.stage}
			</span>
			{#if ageLabel}
				<span class="type-caption text-ink-2">{copy.age}: {ageLabel}</span>
			{/if}
		</div>
		<ol class="m-0 flex list-none gap-1.5 p-0">
			{#each stages as stage, index (stage.id ?? stage.label)}
				<li
					class="flex min-w-0 flex-1 flex-col gap-1"
					aria-current={index === activeIndex ? 'step' : undefined}
				>
					<span
						class={cn(
							'block h-2 rounded-pill transition-colors',
							index <= activeIndex ? 'bg-green-action' : 'bg-surface-fill'
						)}
						aria-hidden="true"
					></span>
					<span
						class={cn(
							'text-12 leading-4',
							index === activeIndex ? 'font-semibold text-green-700' : 'text-ink-2'
						)}
					>
						{stage.label}
					</span>
					{#if stage.startDay !== undefined && stage.endDay !== undefined}
						<span class="type-caption text-ink-2">{copy.daysRange(stage.startDay, stage.endDay)}</span>
					{/if}
				</li>
			{/each}
		</ol>
	{/if}
</div>
