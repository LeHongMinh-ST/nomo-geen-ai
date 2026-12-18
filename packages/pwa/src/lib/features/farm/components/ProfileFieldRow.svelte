<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import type { BadgeTone } from '../profile-model';

	interface Props {
		label: string;
		value: string;
		provenance?: { label: string; tone: BadgeTone } | null;
	}

	let { label, value, provenance }: Props = $props();
</script>

<div class="flex flex-col gap-1 rounded-block border border-line-soft bg-surface-tint p-3">
	<dt class="flex flex-wrap items-center gap-2 type-caption text-ink-2">
		<span>{label}</span>
		{#if provenance}
			<Badge tone={provenance.tone} compact showIcon={false}>{provenance.label}</Badge>
		{/if}
	</dt>
	<dd class="m-0 text-15 leading-6 font-medium break-words text-ink">{value}</dd>
</div>
