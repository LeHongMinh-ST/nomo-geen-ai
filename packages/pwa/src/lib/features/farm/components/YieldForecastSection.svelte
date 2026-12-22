<script lang="ts">
	import EmptyState from '#lib/components/EmptyState.svelte';
	import { productionProfileCopy } from '../constants';
	import ProfileSectionHeader from './ProfileSectionHeader.svelte';

	interface Props {
		number?: number;
	}

	let { number = 6 }: Props = $props();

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
		<EmptyState title={copy.emptyTitle} description={copy.emptyDescription} />
	</div>
</section>
