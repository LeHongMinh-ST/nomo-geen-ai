<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import HealthScoreGauge from '#lib/components/HealthScoreGauge.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { cn } from '#lib/utils/cn';
	import { farmCopy } from '../constants';
	import type { ProductionUnitData, ProductionUnitKind } from '../types';
	import GrowthStageBar from './GrowthStageBar.svelte';

	interface Props {
		unit?: ProductionUnitData | null;
		loading?: boolean;
		error?: string;
		onRetry?: () => void;
		onOpen?: (unit: ProductionUnitData) => void;
		onNextTask?: (unit: ProductionUnitData) => void;
		onAdd?: () => void;
		disabled?: boolean;
		class?: string;
	}

	let {
		unit,
		loading = false,
		error,
		onRetry,
		onOpen,
		onNextTask,
		onAdd,
		disabled = false,
		class: className = ''
	}: Props = $props();

	const copy = farmCopy.production;
	const kindIcon: Record<ProductionUnitKind, 'trong-trot' | 'ga' | 'ao-nuoc'> = {
		crop: 'trong-trot',
		herd: 'ga',
		pond: 'ao-nuoc'
	};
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
			<Skeleton class="size-12 shrink-0 rounded-icon-tile" />
			<div class="flex flex-1 flex-col gap-2">
				<Skeleton class="h-5 w-1/2" />
				<Skeleton class="h-4 w-1/3" />
			</div>
		</div>
		<Skeleton class="h-2.5 w-full rounded-pill" />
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
{:else if !unit}
	<EmptyState
		title={copy.emptyTitle}
		description={copy.emptyDescription}
		actionLabel={onAdd ? copy.addUnit : undefined}
		onAction={onAdd}
		class={className}
	/>
{:else}
	<section
		class={cn(
			'flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4 text-ink',
			className
		)}
	>
		<header class="flex items-start gap-3">
			<span
				class="flex size-12 shrink-0 items-center justify-center rounded-icon-tile border border-divider bg-mint-50 text-green-700"
			>
				<Icon name={kindIcon[unit.kind]} size={24} strokeWidth={1.75} />
			</span>
			<div class="flex min-w-0 flex-1 flex-col gap-0.5">
				<span class="type-caption text-ink-2">{copy.kindLabels[unit.kind]}</span>
				<h2 class="type-card-title m-0 text-ink">{unit.name}</h2>
				{#if unit.subtitle}
					<span class="type-caption text-ink-2">{unit.subtitle}</span>
				{/if}
			</div>
			{#if unit.status && unit.statusLabel}
				<Badge tone={unit.status === 'danger' ? 'danger' : unit.status === 'warning' ? 'warn' : 'safe'}>
					{unit.statusLabel}
				</Badge>
			{/if}
		</header>

		{#if unit.ageLabel}
			<p class="m-0 flex items-center gap-1.5 type-body text-ink-2">
				<Icon name="clock" size={17} strokeWidth={1.75} class="shrink-0 text-green-700" />
				<span>{copy.age}: <span class="font-medium text-ink">{unit.ageLabel}</span></span>
			</p>
		{/if}

		{#if unit.stats && unit.stats.length > 0}
			<dl class="m-0 grid grid-cols-2 gap-2 rounded-block border border-line-soft bg-surface-tint p-3">
				{#each unit.stats as stat (stat.label)}
					<div class="flex flex-col gap-0.5">
						<dt class="type-caption text-ink-2">{stat.label}</dt>
						<dd class="m-0 text-16 font-semibold text-ink">{stat.value}</dd>
					</div>
				{/each}
			</dl>
		{/if}

		{#if unit.stages && unit.stages.length > 0}
			<GrowthStageBar stages={unit.stages} stageIndex={unit.stageIndex} currentLabel={unit.stageLabel} />
		{:else if unit.stageLabel}
			<p class="m-0 type-body text-ink-2">
				{copy.stage}: <span class="font-medium text-ink">{unit.stageLabel}</span>
			</p>
		{/if}

		{#if unit.healthScore !== undefined && unit.healthScore !== null}
			<div class="flex justify-center rounded-block border border-line-soft bg-surface-tint p-2">
				<HealthScoreGauge
					score={unit.healthScore}
					label={copy.health}
					source={unit.healthLabel}
					size="sm"
				/>
			</div>
		{/if}

		<div class="flex flex-col gap-2 rounded-block border border-line-soft bg-surface-tint p-3">
			<span class="type-caption font-medium text-ink-2">{copy.nextTask}</span>
			{#if unit.nextTask}
				<span class="text-15 font-medium text-ink">{unit.nextTask.title}</span>
				{#if unit.nextTask.dueLabel}
					<span class="type-caption text-ink-2">{unit.nextTask.dueLabel}</span>
				{/if}
				{#if onNextTask}
					<Button variant="primary" size="l" full disabled={disabled} onclick={() => onNextTask(unit)}>
						{copy.doNextTask}
					</Button>
				{/if}
			{:else}
				<span class="type-caption text-ink-2">{copy.noNextTask}</span>
			{/if}
		</div>

		{#if onOpen}
			<Button variant="tonal-green" size="m" full disabled={disabled} onclick={() => onOpen(unit)}>
				{farmCopy.common.view}
			</Button>
		{/if}
	</section>
{/if}
