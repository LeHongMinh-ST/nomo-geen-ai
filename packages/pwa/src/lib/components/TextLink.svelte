<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from '#lib/utils/cn';
	import Icon from './Icon.svelte';

	type Tone = 'blue' | 'muted' | 'green';

	interface Props {
		href?: string;
		onclick?: () => void;
		tone?: Tone;
		chevron?: boolean;
		class?: string;
		children: Snippet;
	}

	let {
		href,
		onclick,
		tone = 'blue',
		chevron = false,
		class: className = '',
		children
	}: Props = $props();

	const toneClasses: Record<Tone, string> = {
		blue: 'text-blue-600',
		muted: 'text-ink-2',
		green: 'text-green-700'
	};

	const classes = $derived(
		cn(
			'inline-flex min-h-9 items-center gap-1 type-link no-underline',
			toneClasses[tone],
			className
		)
	);
</script>

{#if href}
	<a {href} class={classes}>
		{@render children()}
		{#if chevron}<Icon name="chevron-right" size={16} strokeWidth={1.75} />{/if}
	</a>
{:else}
	<button type="button" {onclick} class={classes}>
		{@render children()}
		{#if chevron}<Icon name="chevron-right" size={16} strokeWidth={1.75} />{/if}
	</button>
{/if}
