<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import HealthScoreGauge from '#lib/components/HealthScoreGauge.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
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
	const cardStyle =
		'display: flex; flex-direction: column; gap: 12px; border-radius: 16px; background: #FFFFFF; padding: 12px; color: #10261A;';
</script>

{#if loading}
	<div
		role="status"
		class={className}
		style="{cardStyle} border: 1px solid #EEF3EF"
	>
		<div style="display: flex; align-items: center; gap: 12px">
			<Skeleton class="size-12 shrink-0 rounded-icon-tile" />
			<div style="display: flex; flex: 1; flex-direction: column; gap: 8px">
				<Skeleton class="h-5 w-1/2" />
				<Skeleton class="h-4 w-1/3" />
			</div>
		</div>
		<Skeleton class="h-2.5 w-full rounded-pill" />
		<p style="margin: 0; font-size: 13px; color: #5F6F66">{copy.loading}</p>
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
	<section class={className} style="{cardStyle} border: 1px solid #EEF3EF">
		<header style="display: flex; align-items: flex-start; gap: 12px">
			<span
				style="width: 40px; height: 40px; border-radius: 12px; background: #FFFFFF; box-shadow: inset 0 0 0 1.5px #D6EEDC; display: flex; align-items: center; justify-content: center; flex-shrink: 0; color: #1B7A34"
			>
				<Icon name={kindIcon[unit.kind]} size={20} strokeWidth={1.8} />
			</span>
			<div style="display: flex; min-width: 0; flex: 1; flex-direction: column; gap: 1px">
				<span style="font-size: 13px; line-height: 18px; color: #5F6F66">{copy.kindLabels[unit.kind]}</span>
				<h2 style="margin: 0; font-size: 16px; line-height: 22px; font-weight: 500">{unit.name}</h2>
				{#if unit.subtitle}
					<span style="font-size: 13px; line-height: 18px; color: #5F6F66">{unit.subtitle}</span>
				{/if}
			</div>
			{#if unit.status && unit.statusLabel}
				<Badge tone={unit.status === 'danger' ? 'danger' : unit.status === 'warning' ? 'warn' : 'safe'}>
					{unit.statusLabel}
				</Badge>
			{/if}
		</header>

		{#if unit.ageLabel}
			<p style="margin: 0; display: flex; align-items: center; gap: 6px; font-size: 13px; color: #5F6F66">
				<Icon name="clock" size={16} strokeWidth={1.75} />
				<span>{copy.age}: <span style="font-weight: 500; color: #10261A">{unit.ageLabel}</span></span>
			</p>
		{/if}

		{#if unit.stats && unit.stats.length > 0}
			<dl style="margin: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px">
				{#each unit.stats as stat (stat.label)}
					<div
						style="display: flex; flex-direction: column; gap: 2px; border-radius: 14px; background: #F3FAF4; padding: 10px"
					>
						<dt style="font-size: 13px; color: #5F6F66">{stat.label}</dt>
						<dd style="margin: 0; font-size: 16px; font-weight: 600; color: #10261A">{stat.value}</dd>
					</div>
				{/each}
			</dl>
		{/if}

		{#if unit.stages && unit.stages.length > 0}
			<GrowthStageBar stages={unit.stages} stageIndex={unit.stageIndex} currentLabel={unit.stageLabel} />
		{:else if unit.stageLabel}
			<p style="margin: 0; font-size: 13px; color: #5F6F66">
				{copy.stage}: <span style="font-weight: 500; color: #10261A">{unit.stageLabel}</span>
			</p>
		{/if}

		{#if unit.healthScore !== undefined && unit.healthScore !== null}
			<div style="display: flex; justify-content: center; border-radius: 14px; background: #E4F5E8; padding: 8px">
				<HealthScoreGauge
					score={unit.healthScore}
					label={copy.health}
					source={unit.healthLabel}
					size="sm"
				/>
			</div>
		{/if}

		<div
			style="display: flex; flex-direction: column; gap: 8px; border-radius: 14px; background: #F3FAF4; padding: 10px"
		>
			<span style="font-size: 13px; font-weight: 500; color: #5F6F66">{copy.nextTask}</span>
			{#if unit.nextTask}
				<span style="font-size: 15px; font-weight: 500; color: #10261A">{unit.nextTask.title}</span>
				{#if unit.nextTask.dueLabel}
					<span style="font-size: 13px; color: #5F6F66">{unit.nextTask.dueLabel}</span>
				{/if}
				{#if onNextTask}
					<Button variant="primary" size="l" full disabled={disabled} onclick={() => onNextTask(unit)}>
						{copy.doNextTask}
					</Button>
				{/if}
			{:else}
				<span style="font-size: 13px; color: #5F6F66">{copy.noNextTask}</span>
			{/if}
		</div>

		{#if onOpen}
			<Button variant="tonal-green" size="m" full disabled={disabled} onclick={() => onOpen(unit)}>
				{farmCopy.common.view}
			</Button>
		{/if}
	</section>
{/if}
