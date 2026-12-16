<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { IconName } from '#lib/icons/paths';
	import { cn } from '#lib/utils/cn';
	import Icon from './Icon.svelte';

	interface Props {
		title: string;
		description?: string;
		icon?: IconName;
		valueText?: string;
		onclick?: () => void;
		disabled?: boolean;
		class?: string;
		trailing?: Snippet;
	}

	let {
		title,
		description,
		icon,
		valueText,
		onclick,
		disabled = false,
		class: className = '',
		trailing
	}: Props = $props();
</script>

<div class={cn('flex min-h-[60px] items-center gap-3', disabled && 'opacity-60', className)}>
	{#if icon}
		<span
			class="flex size-11 shrink-0 items-center justify-center rounded-block-sm border border-mint-200 bg-mint-50 text-green-700"
		>
			<Icon name={icon} size={22} strokeWidth={1.75} />
		</span>
	{/if}
	<button
		type="button"
		disabled={disabled}
		class="flex min-h-11 min-w-0 flex-1 items-center gap-2 bg-transparent text-left text-ink disabled:cursor-not-allowed"
		onclick={onclick}
	>
		<span class="flex min-w-0 flex-1 flex-col gap-0.5">
			<span class="text-16 font-normal">{title}</span>
			{#if description}<span class="type-caption text-ink-2">{description}</span>{/if}
		</span>
		{#if valueText}<span class="shrink-0 text-14 text-ink-2">{valueText}</span>{/if}
		{#if onclick && !trailing}
			<Icon name="chevron-right" size={18} strokeWidth={1.75} class="shrink-0 text-ink-2" />
		{/if}
	</button>
	{#if trailing}
		<div class="flex shrink-0 items-center">{@render trailing()}</div>
	{/if}
</div>
