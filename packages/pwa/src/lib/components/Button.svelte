<script lang="ts">
	import type { HTMLButtonAttributes, MouseEventHandler } from 'svelte/elements';
	import type { Snippet } from 'svelte';
	import { cn } from '#lib/utils/cn';
	import { buttonClasses, type ButtonSize, type ButtonVariant } from './button-styles';

	interface Props extends Omit<HTMLButtonAttributes, 'children'> {
		variant?: ButtonVariant;
		size?: ButtonSize;
		loading?: boolean;
		full?: boolean;
		children: Snippet;
	}

	let {
		variant = 'primary',
		size = 'l',
		loading = false,
		full = false,
		disabled = false,
		type = 'button',
		class: className = '',
		onclick,
		children,
		...rest
	}: Props = $props();

	const isDisabled = $derived(disabled || loading);
	const handleClick: MouseEventHandler<HTMLButtonElement> = (event) => {
		if (isDisabled) return;
		onclick?.(event);
	};
	const classes = $derived(
		cn(
			buttonClasses(variant, size, className),
			variant === 'primary' && size === 'l' && !isDisabled ? 'shadow-cta' : '',
			full && 'w-full'
		)
	);
</script>

<button
	type={type}
	class={classes}
	disabled={isDisabled}
	aria-busy={loading || undefined}
	onclick={handleClick}
	{...rest}
>
	{#if loading}
		<svg
			class="size-[18px] shrink-0 animate-spin"
			viewBox="0 0 24 24"
			fill="none"
			aria-hidden="true"
		>
			<path
				d="M21 12a9 9 0 1 1-6.22-8.56"
				stroke="currentColor"
				stroke-width="2.5"
				stroke-linecap="round"
			/>
		</svg>
	{/if}
	{@render children()}
</button>
