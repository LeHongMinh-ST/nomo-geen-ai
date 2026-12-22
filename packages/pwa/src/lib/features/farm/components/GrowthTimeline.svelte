<script lang="ts">
	import type { FarmUnitGrowth } from '#lib/kernel/api';
	import { productionProfileCopy } from '../constants';
	import { type ArtKind, growthSteps, isPlantArt, isWaterArt } from '../overview-model';
	import AnimalArt from './AnimalArt.svelte';
	import PlantArt from './PlantArt.svelte';

	interface Props {
		growth: FarmUnitGrowth;
		kind?: ArtKind;
	}

	let { growth, kind = 'leafy' }: Props = $props();

	const steps = $derived(growthSteps(growth));
	const nowIndex = $derived(steps.findIndex((step) => step.state === 'now'));
</script>

<ol
	aria-label={productionProfileCopy.growth.title}
	title={productionProfileCopy.growth.estimate}
	style="position: relative; margin: 4px 0 0; padding: 0; list-style: none; display: flex"
>
	<span
		aria-hidden="true"
		style="position: absolute; left: 0; right: 0; {isWaterArt(kind)
			? 'top: 8px; height: 55px; border-radius: 14px; background: linear-gradient(180deg, #DDF0F7, #A9D5E6)'
			: `top: 56px; height: 7px; border-radius: 6px 6px 3px 3px; background: ${isPlantArt(kind) ? '#B08A5A' : '#8FBF62'}`}"
	></span>
	{#each steps as step, index (index)}
		<li
			aria-current={step.state === 'now' ? 'step' : undefined}
			style="position: relative; flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; text-align: center"
		>
			<svg
				aria-hidden="true"
				width="84"
				height="60"
				viewBox="0 0 84 60"
				style="overflow: visible; opacity: {step.state === 'later' ? 0.45 : 1}"
			>
				{#if isPlantArt(kind)}
					<PlantArt x={42} y={58} level={step.level} {kind} />
				{:else}
					<AnimalArt x={40} y={isWaterArt(kind) ? 52 : 57} {kind} level={step.level} />
				{/if}
			</svg>
			<span
				aria-hidden="true"
				style="position: relative; width: 100%; height: 18px; margin-top: 6px; display: flex; align-items: center; justify-content: center"
			>
				{#if index > 0}
					<span
						style="position: absolute; left: 0; right: 50%; height: 3px; background: {index <= nowIndex
							? '#1E8B3C'
							: '#DCE6DF'}"
					></span>
				{/if}
				{#if index < steps.length - 1}
					<span
						style="position: absolute; left: 50%; right: 0; height: 3px; background: {index < nowIndex
							? '#1E8B3C'
							: '#DCE6DF'}"
					></span>
				{/if}
				<span
					style="position: relative; box-sizing: border-box; border-radius: 999px; {step.state ===
					'now'
						? 'width: 16px; height: 16px; background: #1E8B3C; border: 4px solid #CDEBD4'
						: step.state === 'done'
							? 'width: 10px; height: 10px; background: #1E8B3C'
							: 'width: 10px; height: 10px; background: #FFFFFF; border: 2px solid #C7D5CB'}"
				></span>
			</span>
			<span
				style="padding: 0 2px; font-size: 13px; line-height: 17px; font-weight: {step.state === 'now'
					? 600
					: 400}; color: {step.state === 'now'
					? '#1B7A34'
					: step.state === 'done'
						? '#10261A'
						: '#5F6F66'}"
			>
				{step.label}
			</span>
			<span style="font-size: 12px; line-height: 16px; color: #5F6F66">{step.dateLabel}</span>
		</li>
	{/each}
</ol>
