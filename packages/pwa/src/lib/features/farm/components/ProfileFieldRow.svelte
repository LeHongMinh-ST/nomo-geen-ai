<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import type { BadgeTone } from '../profile-model';

	interface Props {
		label: string;
		value: string;
		provenance?: { label: string; tone: BadgeTone } | null;
		divider?: boolean;
	}

	let { label, value, provenance, divider = true }: Props = $props();
</script>

<div
	style="display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; padding: 11px 0; {divider
		? 'border-bottom: 1px solid #EEF3EF;'
		: ''} font-size: 15px"
>
	<dt style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px; color: #5F6F66">
		<span>{label}</span>
		{#if provenance}
			<Badge tone={provenance.tone} compact showIcon={false}>{provenance.label}</Badge>
		{/if}
	</dt>
	<dd style="margin: 0; font-weight: 600; text-align: right; color: #10261A; overflow-wrap: anywhere">
		{value}
	</dd>
</div>
