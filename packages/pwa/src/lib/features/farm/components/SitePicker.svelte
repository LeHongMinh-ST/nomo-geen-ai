<script lang="ts">
	import type { FarmProfileSite } from '#lib/kernel/api';
	import { centerChild } from '../center-child';
	import { productionProfileCopy } from '../constants';
	import { activeUnitsOf, artKindOf } from '../overview-model';
	import SpeciesThumb from './SpeciesThumb.svelte';

	interface Props {
		sites: FarmProfileSite[];
		selectedId: string;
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
	aria-label={productionProfileCopy.main.sites}
	style="position: relative; margin: 8px 0 0; padding: 4px 14px 0; border: 0; min-width: 0; display: flex; gap: 4px; overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: none"
>
	{#each sites as site (site.id)}
		{@const active = site.id === selectedId}
		{@const unit = activeUnitsOf(site)[0]}
		<button
			type="button"
			class="ng-btn"
			aria-pressed={active}
			onclick={() => onSelect(site)}
			style="width: 84px; flex-shrink: 0; display: flex; flex-direction: column; align-items: center; gap: 6px"
		>
			<span
				style="border-radius: 999px; border: 3px solid {active
					? '#1E8B3C'
					: '#FFFFFF'}; display: flex"
			>
				<SpeciesThumb kind={unit ? artKindOf(unit) : null} size={54} />
			</span>
			<span
				style="max-width: 100%; box-sizing: border-box; padding: 1px 6px; border-radius: 9px; font-size: 13px; line-height: 16px; text-align: center; overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; {active
					? 'background: #1E8B3C; color: #FFFFFF; font-weight: 600'
					: 'background: rgba(255, 255, 255, 0.82); color: #10261A'}"
			>
				{site.name}
			</span>
		</button>
	{/each}
</fieldset>
