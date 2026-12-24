<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLButtonAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLButtonAttributes, 'children' | 'class'> {
		variant?: 'primary' | 'secondary' | 'danger';
		size?: 'm' | 'sm';
		full?: boolean;
		loading?: boolean;
		children: Snippet;
	}

	let {
		variant = 'primary',
		size = 'm',
		full = false,
		loading = false,
		disabled = false,
		type = 'button',
		onclick,
		children,
		...rest
	}: Props = $props();

	const classes = $derived([
		'admin-btn',
		`admin-btn-${variant}`,
		size === 'sm' ? 'admin-btn-sm' : '',
		full ? 'admin-btn-block' : ''
	]
		.filter(Boolean)
		.join(' '));
</script>

<button
	type={type}
	class={classes}
	disabled={disabled || loading}
	aria-busy={loading || undefined}
	{onclick}
	{...rest}
>
	{#if loading}…{:else}{@render children()}{/if}
</button>
