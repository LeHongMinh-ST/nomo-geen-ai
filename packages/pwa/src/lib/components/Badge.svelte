<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { IconName } from '#lib/icons/paths';
	import { cn } from '#lib/utils/cn';
	import Icon from './Icon.svelte';

	type Tone = 'safe' | 'warn' | 'danger' | 'info' | 'neutral';

	interface Props {
		tone?: Tone;
		compact?: boolean;
		icon?: IconName | null;
		showIcon?: boolean;
		class?: string;
		children: Snippet;
	}

	let {
		tone = 'safe',
		compact = false,
		icon,
		showIcon = true,
		class: className = '',
		children
	}: Props = $props();

	const toneClasses: Record<Tone, string> = {
		safe: 'bg-mint-100 text-green-700',
		warn: 'bg-yellow-50 text-yellow-ink',
		danger: 'bg-red-50 text-red-ink',
		info: 'bg-blue-50 text-blue-600',
		neutral: 'bg-surface-fill text-ink-2'
	};

	const toneIcons: Record<Tone, IconName | null> = {
		safe: 'check',
		warn: 'alert-dot',
		danger: 'x',
		info: 'info',
		neutral: null
	};

	const resolvedIcon = $derived(icon === undefined ? toneIcons[tone] : icon);
	const strokeWidth = $derived(compact ? 2 : 2.25);
</script>

<span
	class={cn(
		'inline-flex shrink-0 items-center rounded-pill',
		compact ? 'gap-1 px-2 py-0.5 text-13 font-medium' : 'type-badge gap-1.5 px-[14px] py-[5px] pl-2.5',
		toneClasses[tone],
		!compact && 'min-w-[108px]',
		className
	)}
>
	{#if showIcon && resolvedIcon}
		<Icon
			name={resolvedIcon}
			size={compact ? 13 : 16}
			strokeWidth={strokeWidth}
			class="shrink-0"
		/>
	{/if}
	{@render children()}
</span>
