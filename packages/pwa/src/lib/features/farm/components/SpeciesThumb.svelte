<script lang="ts">
	import { type ArtKind, isPlantArt, isWaterArt } from '../overview-model';
	import AnimalArt from './AnimalArt.svelte';
	import PlantArt from './PlantArt.svelte';

	/** Round picture of a crop or animal, so a place is known before its name is read. */
	let { kind, size }: { kind: ArtKind | null; size: number } = $props();

	const background = $derived(
		!kind ? '#E9EEEA' : isPlantArt(kind) ? '#E3F3D6' : isWaterArt(kind) ? '#CFE9F4' : '#FBEBCB',
	);
</script>

<span
	aria-hidden="true"
	style="width: {size}px; height: {size}px; flex-shrink: 0; border-radius: 999px; background: {background}; display: flex; align-items: center; justify-content: center"
>
	{#if kind}
		<svg aria-hidden="true" width="82%" height="82%" viewBox="0 0 84 72">
			{#if isPlantArt(kind)}
				<PlantArt x={42} y={66} level={4} {kind} />
			{:else}
				<AnimalArt x={40} y={isWaterArt(kind) ? 58 : 64} level={4} {kind} />
			{/if}
		</svg>
	{/if}
</span>
