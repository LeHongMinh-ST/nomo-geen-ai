<script lang="ts">
	import type { FarmProfileSite } from '#lib/kernel/api';
	import { centerChild } from '../center-child';
	import { productionProfileCopy } from '../constants';
	import { activeUnitsOf, artKindOf } from '../overview-model';
	import { areaLabel } from '../profile-model';
	import SpeciesThumb from './SpeciesThumb.svelte';

	interface Props {
		sites: FarmProfileSite[];
		selectedId: string | null;
		onSelect: (site: FarmProfileSite) => void;
	}

	let { sites, selectedId, onSelect }: Props = $props();
	let strip = $state<HTMLElement>();

	$effect(() => {
		centerChild(strip, sites.findIndex((site) => site.id === selectedId));
	});
</script>

<fieldset
	bind:this={strip}
	style="position: relative; display: flex; gap: 8px; margin: 0; padding: 0 16px 10px; border: 0; min-width: 0; overflow-x: auto; scrollbar-width: none"
	aria-label={productionProfileCopy.care.sitesTitle}
>
	{#each sites as site (site.id)}
		{@const active = selectedId === site.id}
		{@const unit = activeUnitsOf(site)[0]}
		<button
			type="button"
			class="ng-btn"
			aria-pressed={active}
			onclick={() => onSelect(site)}
			style="min-height: 44px; padding: 0 14px 0 {unit ? 5 : 14}px; border-radius: 999px; box-sizing: border-box; border: 1px solid {active
				? '#1E8B3C'
				: '#DCE6DF'}; {active
				? 'background: #1E8B3C; color: #FFFFFF;'
				: 'background: #FFFFFF; color: #10261A;'} font-size: 14px; font-weight: {active
				? 500
				: 400}; display: flex; align-items: center; gap: 4px; white-space: nowrap; flex-shrink: 0"
		>
			{#if unit}<SpeciesThumb kind={artKindOf(unit)} size={32} />{/if}
			<span>{site.name}</span>{#if site.areaM2 !== null && site.areaM2 !== undefined}
				<span>· {areaLabel(site.areaM2, site.areaPrecision === 'APPROX')}</span>{/if}
		</button>
	{/each}
</fieldset>
