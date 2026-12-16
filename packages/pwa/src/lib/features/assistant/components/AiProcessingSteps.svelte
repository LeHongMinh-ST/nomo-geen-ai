<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import ProgressSteps from '#lib/components/ProgressSteps.svelte';
	import type { ProgressStep } from '#lib/components/types';

	interface Props {
		steps: ProgressStep[];
		title?: string;
		description?: string;
		cancelLabel?: string;
		oncancel?: () => void;
		class?: string;
	}

	let {
		steps,
		title = 'Đang phân tích',
		description,
		cancelLabel = 'Hủy',
		oncancel,
		class: className = ''
	}: Props = $props();
</script>

<div class={`flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4 ${className}`}>
	<div class="flex flex-col gap-1">
		<h3 class="type-card-title m-0 text-ink">{title}</h3>
		{#if description}<p class="m-0 type-caption text-ink-2">{description}</p>{/if}
	</div>
	<ProgressSteps {steps} />
	{#if oncancel}
		<Button variant="tonal-green" size="dialog" full onclick={oncancel}>{cancelLabel}</Button>
	{/if}
</div>
