<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import ProgressBar from '#lib/components/ProgressBar.svelte';
	import { cn } from '#lib/utils/cn';
	import { safetyCopy } from '../constants';

	interface Props {
		value: number;
		label?: string;
		hint?: string;
		class?: string;
	}

	let {
		value,
		label = safetyCopy.preHarvest.completenessTitle,
		hint,
		class: className = ''
	}: Props = $props();

	const pct = $derived(
		Math.round(Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0)))
	);
	const tone = $derived<'green' | 'yellow' | 'red'>(pct >= 90 ? 'green' : pct >= 70 ? 'yellow' : 'red');
</script>

<div class={cn('flex flex-col gap-1.5', className)}>
	<div class="flex flex-col gap-0.5">
		<span class="type-caption font-medium text-ink-2">{label}</span>
	</div>
	<ProgressBar
		value={pct}
		label={safetyCopy.preHarvest.completenessLabel(pct)}
		showValue
		{tone}
	/>
	{#if pct < 70}
		<p class="m-0 flex items-start gap-1.5 type-caption text-red-ink" role="status">
			<Icon name="alert-circle" size={15} strokeWidth={2} class="mt-0.5 shrink-0" />
			<span>{safetyCopy.preHarvest.completenessLow}</span>
		</p>
	{:else if hint}
		<p class="m-0 type-caption text-ink-2">{hint}</p>
	{:else}
		<p class="m-0 type-caption text-ink-2">{safetyCopy.preHarvest.completenessHint}</p>
	{/if}
</div>
