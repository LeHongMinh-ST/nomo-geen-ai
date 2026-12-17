<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import HealthScoreGauge from '#lib/components/HealthScoreGauge.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { cn } from '#lib/utils/cn';
	import { farmCopy } from '../constants';
	import type { CropDetailData } from '../types';
	import GrowthStageBar from './GrowthStageBar.svelte';

	interface Props {
		crop?: CropDetailData | null;
		loading?: boolean;
		error?: string;
		onRetry?: () => void;
		onBack?: () => void;
		onEdit?: () => void;
		onNextTask?: () => void;
		onAdd?: () => void;
		disabled?: boolean;
		class?: string;
	}

	let {
		crop,
		loading = false,
		error,
		onRetry,
		onBack,
		onEdit,
		onNextTask,
		onAdd,
		disabled = false,
		class: className = ''
	}: Props = $props();

	const copy = farmCopy.production;

	const meta = $derived.by(() => {
		const items: Array<{ label: string; value: string }> = [];
		if (!crop) return items;
		if (crop.ageLabel) items.push({ label: copy.age, value: crop.ageLabel });
		if (crop.areaLabel) items.push({ label: copy.area, value: crop.areaLabel });
		if (crop.plantedAtLabel) {
			items.push({ label: copy.plantedAt, value: crop.plantedAtLabel });
		}
		if (crop.harvestWindowLabel) {
			items.push({ label: copy.harvestWindow, value: crop.harvestWindowLabel });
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
		<Skeleton class="h-6 w-2/3" />
		<Skeleton class="h-4 w-1/2" />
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
{:else if !crop}
	<EmptyState
		title={copy.emptyTitle}
		description={copy.emptyDescription}
		actionLabel={onAdd ? copy.addUnit : undefined}
		onAction={onAdd}
		class={className}
	/>
{:else}
	<header
		class={cn(
			'flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4 text-ink',
			className
		)}
	>
		<div class="flex items-start gap-2">
			{#if onBack}
				<IconButton
					label={farmCopy.common.back}
					icon="arrow-left"
					variant="plain"
					{disabled}
					onclick={onBack}
				/>
			{/if}
			<div class="flex min-w-0 flex-1 flex-col gap-0.5">
				<h2 class="type-hero m-0 text-ink">{crop.name}</h2>
				{#if crop.variety}
					<span class="type-caption text-ink-2">{crop.variety}</span>
				{/if}
				{#if crop.siteLabel}
					<span class="flex items-center gap-1 type-caption text-ink-2">
						<Icon name="vi-tri" size={14} strokeWidth={1.75} />
						{crop.siteLabel}
					</span>
				{/if}
			</div>
			{#if onEdit}
				<Button variant="tonal-green" size="m" {disabled} onclick={onEdit}>
					{farmCopy.common.edit}
				</Button>
			{/if}
		</div>

		{#if meta.length > 0}
			<dl class="m-0 grid grid-cols-2 gap-2 rounded-block border border-line-soft bg-surface-tint p-3">
				{#each meta as item (item.label)}
					<div class="flex flex-col gap-0.5">
						<dt class="type-caption text-ink-2">{item.label}</dt>
						<dd class="m-0 text-15 font-medium text-ink">{item.value}</dd>
					</div>
				{/each}
			</dl>
		{/if}

		<GrowthStageBar
			stages={crop.stages ?? []}
			stageIndex={crop.stageIndex}
			currentLabel={crop.stageLabel}
			ageLabel={crop.ageLabel}
		/>

		<div class="flex flex-col items-center gap-1 rounded-block border border-line-soft bg-surface-tint p-2">
			{#if crop.healthScore !== undefined && crop.healthScore !== null}
				<HealthScoreGauge
					score={crop.healthScore}
					label={copy.health}
					source={crop.healthSource ?? crop.healthLabel}
					size="sm"
				/>
			{:else}
				<p class="m-0 type-caption text-ink-2">{farmCopy.farmSummary.noHealth}</p>
			{/if}
		</div>

		<div class="flex flex-col gap-2 rounded-block border border-line-soft bg-surface-tint p-3">
			<span class="type-caption font-medium text-ink-2">{copy.nextTask}</span>
			{#if crop.nextTask}
				<span class="text-15 font-medium text-ink">{crop.nextTask.title}</span>
				{#if crop.nextTask.dueLabel}
					<span class="type-caption text-ink-2">{crop.nextTask.dueLabel}</span>
				{/if}
				{#if onNextTask}
					<Button variant="primary" size="l" full {disabled} onclick={onNextTask}>
						{copy.doNextTask}
					</Button>
				{/if}
			{:else}
				<span class="type-caption text-ink-2">{copy.noNextTask}</span>
			{/if}
		</div>
	</header>
{/if}
