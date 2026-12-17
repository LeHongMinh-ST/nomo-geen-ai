<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { cn } from '#lib/utils/cn';
	import { cameraCopy } from '../constants';
	import type { PlantIdentification } from '../types';

	interface Props {
		result?: PlantIdentification | null;
		loading?: boolean;
		error?: string;
		disabled?: boolean;
		adding?: boolean;
		added?: boolean;
		onAddToFarm?: () => void;
		onUndoAdd?: () => void;
		onRetake?: () => void;
		onRetry?: () => void;
		class?: string;
	}

	let {
		result,
		loading = false,
		error,
		disabled = false,
		adding = false,
		added = false,
		onAddToFarm,
		onUndoAdd,
		onRetake,
		onRetry,
		class: className = ''
	}: Props = $props();

	const busy = $derived(disabled || adding || loading);
	const confidence = $derived.by(() => {
		if (result?.confidence === undefined || !Number.isFinite(result.confidence)) return null;
		return Math.round(Math.min(100, Math.max(0, result.confidence)));
	});
	const careRows = $derived.by(() => {
		const needs = result?.careNeeds;
		if (!needs) return [];
		const rows: { key: string; label: string; value: string }[] = [];
		if (needs.water) rows.push({ key: 'water', label: cameraCopy.plant.care.water, value: needs.water });
		if (needs.light) rows.push({ key: 'light', label: cameraCopy.plant.care.light, value: needs.light });
		if (needs.fertilizer) {
			rows.push({
				key: 'fertilizer',
				label: cameraCopy.plant.care.fertilizer,
				value: needs.fertilizer
			});
		}
		return rows;
	});
</script>

{#if loading}
	<article
		aria-busy="true"
		class={cn(
			'flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4 text-ink',
			className
		)}
	>
		<div class="flex items-center gap-3" role="status">
			<Skeleton class="size-14 shrink-0 rounded-thumb-lg" />
			<div class="flex flex-1 flex-col gap-1.5">
				<Skeleton class="h-4 w-2/3" />
				<Skeleton class="h-3 w-1/2" />
			</div>
		</div>
		<Skeleton class="h-4 w-full" />
		<Skeleton class="h-4 w-3/4" />
		<p class="m-0 type-caption text-ink-2">{cameraCopy.plant.loading}</p>
	</article>
{:else if error}
	<article
		class={cn(
			'flex flex-col gap-3 rounded-card border-[1.5px] border-red-border bg-white p-4 text-ink',
			className
		)}
	>
		<InlineBanner
			tone="danger"
			title={cameraCopy.plant.errorTitle}
			description={error || cameraCopy.plant.errorDetail}
			actionLabel={onRetry ? cameraCopy.plant.retry : undefined}
			onAction={onRetry}
		/>
		{#if onRetake}
			<Button variant="tonal-green" size="m" full disabled={disabled} onclick={onRetake}>
				{cameraCopy.plant.retake}
			</Button>
		{/if}
	</article>
{:else if result}
	<article
		class={cn(
			'flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4 text-ink',
			className
		)}
	>
		<header class="flex items-start gap-3">
			{#if result.imageUrl}
				<img
					src={result.imageUrl}
					alt={result.imageAlt ?? cameraCopy.plant.imageAlt}
					class="size-16 shrink-0 rounded-thumb object-cover"
				/>
			{:else}
				<span
					class="flex size-14 shrink-0 items-center justify-center rounded-pill bg-mint-100 text-green-700"
				>
					<Icon name="leaf" size={26} strokeWidth={1.75} />
				</span>
			{/if}
			<div class="flex min-w-0 flex-1 flex-col gap-1">
				<span class="type-caption text-ink-2">{cameraCopy.plant.title}</span>
				<h3 class="type-card-title m-0 text-ink">{result.speciesName}</h3>
				{#if result.scientificName}
					<p class="m-0 type-caption italic text-ink-2">{result.scientificName}</p>
				{/if}
				{#if confidence !== null}
					<div class="mt-1">
						<Badge tone="info" compact>{cameraCopy.plant.confidence(confidence)}</Badge>
					</div>
				{/if}
			</div>
		</header>

		{#if result.estimatedStage}
			<div class="flex flex-col gap-1 rounded-block bg-surface-tint p-3">
				<span class="type-caption text-ink-2">{cameraCopy.plant.stageLabel}</span>
				<span class="text-15 font-semibold text-ink">{result.estimatedStage}</span>
			</div>
		{/if}

		{#if careRows.length}
			<section class="flex flex-col gap-2">
				<h4 class="m-0 text-15 font-semibold text-ink">{cameraCopy.plant.careTitle}</h4>
				<dl class="m-0 grid grid-cols-1 gap-2">
					{#each careRows as row (row.key)}
						<div class="flex items-start justify-between gap-3 rounded-block border border-line-soft bg-white px-3 py-2">
							<dt class="type-caption text-ink-2">{row.label}</dt>
							<dd class="m-0 text-right text-15 text-ink">{row.value}</dd>
						</div>
					{/each}
				</dl>
			</section>
		{/if}

		{#if result.regionWarning}
			<InlineBanner
				tone="warn"
				title={cameraCopy.plant.regionWarningTitle}
				description={result.regionWarning}
			/>
		{/if}

		{#if added}
			<InlineBanner
				tone="safe"
				title={cameraCopy.plant.addedTitle}
				description={cameraCopy.plant.addedDetail}
				actionLabel={onUndoAdd ? cameraCopy.plant.undo : undefined}
				onAction={onUndoAdd}
			/>
		{/if}

		<div class="flex flex-col gap-2">
			{#if !added}
				<Button
					variant="primary"
					size="l"
					full
					loading={adding}
					disabled={busy}
					onclick={onAddToFarm}
				>
					{adding ? cameraCopy.plant.adding : cameraCopy.plant.addToFarm}
				</Button>
			{/if}
			{#if onRetake}
				<Button variant="tonal-green" size="m" full disabled={busy} onclick={onRetake}>
					{cameraCopy.plant.retake}
				</Button>
			{/if}
		</div>

		<p class="m-0 border-t border-line-soft pt-3 text-center type-caption text-ink-2">
			{result.disclaimer ?? cameraCopy.plant.disclaimer}
		</p>
	</article>
{:else}
	<EmptyState
		title={cameraCopy.plant.emptyTitle}
		description={cameraCopy.plant.emptyDetail}
		actionLabel={onRetake ? cameraCopy.plant.retake : undefined}
		onAction={onRetake}
		class={className}
	/>
{/if}
