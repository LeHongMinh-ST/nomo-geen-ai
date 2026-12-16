<script lang="ts">
	import type { HTMLButtonAttributes } from 'svelte/elements';
	import type { Snippet } from 'svelte';
	import { cn } from '#lib/utils/cn';
	import Icon from './Icon.svelte';
	import type { IconName } from '#lib/icons/paths';

	type Variant = 'white' | 'floating' | 'overlay' | 'ai' | 'plain';

	interface Props extends Omit<HTMLButtonAttributes, 'children' | 'aria-label'> {
		/** Bắt buộc cho accessibility (TalkBack/VoiceOver). */
		label: string;
		variant?: Variant;
		size?: 44 | 60;
		icon?: IconName;
		iconStrokeWidth?: number;
		children?: Snippet;
	}

	let {
		label,
		variant = 'white',
		size = 44,
		icon,
		iconStrokeWidth = 1.75,
		type = 'button',
		class: className = '',
		children,
		...rest
	}: Props = $props();

	const variantClasses: Record<Variant, string> = {
		white: 'bg-white text-ink',
		floating: 'bg-white text-ink shadow-lift-sm',
		overlay: 'bg-black/35 text-white',
		ai: 'bg-green-action text-white shadow-cta-ai',
		plain: 'bg-transparent text-green-700'
	};
</script>

<button
	type={type}
	aria-label={label}
	class={cn(
		'relative inline-flex shrink-0 items-center justify-center rounded-pill transition-[color,background-color,transform] duration-150 active:scale-95 active:brightness-95 disabled:cursor-not-allowed',
		size === 44 ? 'size-11' : 'size-[60px]',
		variantClasses[variant],
		className
	)}
	{...rest}
>
	{#if children}
		{@render children()}
	{:else if icon}
		<Icon name={icon} size={size === 44 ? 22 : 32} strokeWidth={iconStrokeWidth} />
	{/if}
</button>
