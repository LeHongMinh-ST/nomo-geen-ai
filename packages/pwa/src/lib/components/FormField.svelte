<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from '#lib/utils/cn';
	import Icon from './Icon.svelte';

	interface Props {
		label: string;
		for?: string;
		hint?: string;
		error?: string;
		required?: boolean;
		class?: string;
		children: Snippet;
	}

	let {
		label,
		for: id,
		hint,
		error,
		required = false,
		class: className = '',
		children
	}: Props = $props();
</script>

<div class={cn('flex flex-col gap-1.5', className)}>
	<label for={id} class="text-15 font-medium text-ink">
		{label}
		{#if required}<span class="text-red-ink" aria-hidden="true">*</span>{/if}
	</label>
	{@render children()}
	{#if error}
		<p class="m-0 flex items-center gap-1 type-caption text-red-ink" role="alert">
			<Icon name="alert-dot" size={14} strokeWidth={2.25} class="shrink-0" />
			{error}
		</p>
	{:else if hint}
		<p class="m-0 type-caption text-ink-2">{hint}</p>
	{/if}
</div>
