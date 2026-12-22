<script lang="ts">
	import type { FarmUnitGrowth } from '#lib/kernel/api';
	import { productionProfileCopy } from '../constants';
	import { formatDateLabel } from '../profile-model';
	import GrowthStageBar from './GrowthStageBar.svelte';

	interface Props {
		units: FarmUnitGrowth[];
		onMakePlan?: (unit: FarmUnitGrowth) => void;
	}

	let { units, onMakePlan }: Props = $props();

	const copy = productionProfileCopy.growth;
</script>

<ul style="margin: 0; padding: 0; list-style: none">
	{#each units as unit (unit.unitId)}
		<li style="padding: 12px 0; border-bottom: 1px solid #EEF3EF; display: grid; gap: 8px">
			<div style="display: flex; justify-content: space-between; align-items: baseline; gap: 12px">
				<span style="display: grid; gap: 2px; min-width: 0">
					<b style="font-size: 15px; font-weight: 600; color: #10261A">{unit.speciesLabel}</b>
					<span style="font-size: 13px; color: #5F6F66">{unit.siteName}</span>
				</span>
				<span style="font-size: 14px; color: #3F5560; text-align: right">
					{unit.ageDays >= 0
						? copy.age(unit.ageDays)
						: copy.notStarted(formatDateLabel(unit.startDate))}
				</span>
			</div>
			{#if unit.growth}
				<GrowthStageBar stages={unit.growth.stages} stageIndex={unit.growth.stageIndex} />
				{#if unit.growth.expectedHarvestDate}
					<span style="font-size: 13px; color: #3F5560">
						{copy.harvestOn(formatDateLabel(unit.growth.expectedHarvestDate))}
					</span>
				{/if}
			{/if}
			{#if unit.canPlan && onMakePlan}
				<button
					type="button"
					class="ng-btn"
					aria-label={copy.makePlanLabel(unit.speciesLabel)}
					onclick={() => onMakePlan(unit)}
					style="justify-self: start; min-height: 44px; padding: 0 16px; border-radius: 999px; background: #1E8B3C; color: #FFFFFF; font-size: 14px; font-weight: 500"
				>
					{copy.makePlan}
				</button>
			{:else if !unit.hasPlan && !unit.growth && unit.ageDays >= 0}
				<span style="font-size: 13px; color: #5F6F66">{copy.noTemplate}</span>
			{/if}
		</li>
	{/each}
</ul>
{#if units.some((unit) => unit.growth)}
	<p style="margin: 8px 0 0; font-size: 13px; color: #5F6F66">{copy.estimate}</p>
{/if}
