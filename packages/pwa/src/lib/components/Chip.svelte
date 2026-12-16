<script lang="ts">
	import type { HTMLButtonAttributes } from 'svelte/elements';
	import type { Snippet } from 'svelte';
	import { cn } from '#lib/utils/cn';
	import Icon from './Icon.svelte';
	import type { IconName } from '#lib/icons/paths';

	type Variant = 'filter' | 'suggestion' | 'option' | 'domain';

	interface Props extends Omit<HTMLButtonAttributes, 'children'> {
		variant?: Variant;
		selected?: boolean;
		icon?: IconName;
		count?: number;
		children: Snippet;
	}

	let {
		variant = 'filter',
		selected = false,
		icon,
		count,
		type = 'button',
		class: className = '',
		children,
		...rest
	}: Props = $props();
</script>

{#if variant === 'option'}
	<button
		type={type}
		aria-pressed={selected}
		class={cn(
			'inline-flex h-12 shrink-0 items-center gap-2 rounded-pill pl-1.5 pr-4 text-15 transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.98]',
			selected
				? 'border-[1.5px] border-green-action bg-green-600 font-medium text-white active:bg-green-pressed'
				: 'border border-line bg-white font-normal',
			className
		)}
		{...rest}
	>
		{#if icon}
			<span
				class={cn(
					'flex size-9 shrink-0 items-center justify-center rounded-pill',
					selected ? 'bg-white' : 'bg-mint-50'
				)}
			>
				<Icon name={icon} size={20} strokeWidth={1.75} class="text-green-action" />
			</span>
		{/if}
		<span class={cn('whitespace-nowrap', selected ? 'text-white' : 'text-ink')}>{@render children()}</span>
	</button>
{:else if variant === 'suggestion'}
	<button
		type={type}
		class={cn(
			'inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-pill border border-mint-200 bg-mint-50 px-3.5 py-2 text-14 text-ink transition-[background-color,transform] duration-150 active:scale-[0.98] active:bg-mint-100',
			className
		)}
		{...rest}
	>
		<Icon name="chat" size={16} strokeWidth={1.75} class="shrink-0 text-green-action" />
		{@render children()}
	</button>
{:else if variant === 'domain'}
	<button
		type={type}
		aria-pressed={selected}
		class={cn(
			'inline-flex h-10 shrink-0 items-center gap-1.5 rounded-pill px-[14px] pl-[11px] text-15 transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.98]',
			selected
				? 'border border-green-600 bg-green-600 font-semibold text-white active:bg-green-pressed'
				: 'border border-line bg-white font-normal text-ink',
			className
		)}
		{...rest}
	>
		{#if icon}
			<Icon
				name={icon}
				size={17}
				strokeWidth={1.9}
				class={selected ? 'text-white' : 'text-green-700'}
			/>
		{/if}
		<span class="whitespace-nowrap">{@render children()}</span>
		{#if count !== undefined}
			<span class={cn('font-semibold', selected ? 'text-white' : 'text-green-700')}>{count}</span>
		{/if}
	</button>
{:else}
	<button
		type={type}
		aria-pressed={selected}
		class={cn(
			'inline-flex h-11 shrink-0 items-center rounded-pill px-5 text-15 transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.98]',
			selected
				? 'border border-green-600 bg-green-600 font-medium text-white active:bg-green-pressed'
				: 'border border-line bg-white font-normal text-green-700 active:bg-mint-50',
			className
		)}
		{...rest}
	>
		{@render children()}
	</button>
{/if}
