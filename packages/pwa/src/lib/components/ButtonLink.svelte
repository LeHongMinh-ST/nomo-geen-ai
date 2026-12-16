<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAnchorAttributes } from 'svelte/elements';
	import { cn } from '#lib/utils/cn';
	import { type ButtonSize, type ButtonVariant, buttonClasses } from './button-styles';

	interface Props extends Omit<HTMLAnchorAttributes, 'children' | 'class' | 'href'> {
		href: string;
		variant?: ButtonVariant;
		size?: ButtonSize;
		full?: boolean;
		class?: string;
		children: Snippet;
	}

	let {
		href,
		variant = 'primary',
		size = 'l',
		full = false,
		class: className = '',
		children,
		...rest
	}: Props = $props();

	const classes = $derived(
		cn(
			buttonClasses(variant, size, className),
			variant === 'primary' && size === 'l' ? 'shadow-cta' : '',
			full && 'w-full'
		)
	);
</script>

<a {href} class={classes} {...rest}>
	{@render children()}
</a>
