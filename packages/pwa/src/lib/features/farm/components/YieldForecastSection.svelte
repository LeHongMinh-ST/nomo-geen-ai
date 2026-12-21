<script lang="ts">
	import EmptyState from '#lib/components/EmptyState.svelte';
	import { productionProfileCopy } from '../constants';
	import ProfileContextNote from './ProfileContextNote.svelte';
	import ProfileSectionHeader from './ProfileSectionHeader.svelte';

	interface Props {
		number?: number;
		populated?: boolean;
		contextLabel?: string;
	}

	let { number = 6, populated = false, contextLabel }: Props = $props();

	const copy = productionProfileCopy.yieldForecast;
</script>

<section
	aria-labelledby="farm-yield-heading"
	style="margin: 14px 16px 0; padding: 16px; background: #FFFFFF; border-radius: 22px; box-shadow: 0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07)"
>
	<ProfileSectionHeader
		id="farm-yield-heading"
		{number}
		title={productionProfileCopy.sections.yield}
	/>

	<div style="margin-top: 8px">
		{#if populated}
			<div style="display: flex; gap: 10px">
				<span
					style="flex: 1; padding: 12px; border-radius: 16px; background: #E4F5E8; display: flex; flex-direction: column"
				>
					<span style="font-size: 13px; color: #3F5560">{copy.predictedLabel}</span>
					<b style="font-size: 22px; font-weight: 700; color: #1B7A34">{copy.predictedValue}</b>
				</span>
				<span
					style="flex: 1; padding: 12px; border-radius: 16px; background: #F3F8FC; display: flex; flex-direction: column"
				>
					<span style="font-size: 13px; color: #3F5560">{copy.harvestTimeLabel}</span>
					<b style="font-size: 19px; line-height: 29px; font-weight: 700">{copy.harvestTimeValue}</b>
				</span>
			</div>
			<ProfileContextNote label={contextLabel} />
		{:else}
			<EmptyState title={copy.emptyTitle} description={copy.emptyDescription} />
		{/if}
	</div>
</section>
