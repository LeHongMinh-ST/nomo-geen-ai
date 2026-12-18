<script lang="ts">
	import { cn } from '#lib/utils/cn';
	import Icon from './Icon.svelte';
	import NavIcon from './NavIcon.svelte';
	import type { NavValue } from './types';

	interface Props {
		active?: NavValue;
		fixed?: boolean;
		onNavigate?: (value: NavValue) => void;
		class?: string;
	}

	let {
		active = 'trang-chu',
		fixed = true,
		onNavigate,
		class: className = ''
	}: Props = $props();

	const items: { value: NavValue; label: string }[] = [
		{ value: 'trang-chu', label: 'Trang chủ' },
		{ value: 'ai', label: 'AI' },
		{ value: 'ca-nhan', label: 'Cá nhân' }
	];
</script>

<div
	class={cn(
		'relative z-40 w-full max-w-[430px]',
		fixed
			? 'pointer-events-none fixed bottom-0 left-1/2 h-[calc(116px+env(safe-area-inset-bottom,0px))] -translate-x-1/2'
			: 'h-[116px]',
		className
	)}
>
	<nav
		aria-label="Điều hướng chính"
		class="pointer-events-auto absolute inset-x-0 bottom-0 grid h-[calc(88px+env(safe-area-inset-bottom,0px))] grid-cols-3 rounded-t-[22px] bg-white pt-2.5 pb-[env(safe-area-inset-bottom,0px)] shadow-nav-strong"
	>
		{#each items as item (item.value)}
			{#if item.value === 'ai'}
				<button
					type="button"
					aria-label="AI"
					aria-current={active === 'ai' ? 'page' : undefined}
					class="mx-auto flex h-12 min-w-[88px] items-center justify-center gap-1.5 self-start rounded-pill bg-green-action px-4 text-white shadow-cta-ai transition-transform duration-100 active:scale-95 active:brightness-95"
					onclick={() => onNavigate?.('ai')}
				>
					<Icon name="nhan-dien" size={24} strokeWidth={2} />
					<span class="text-13 leading-[18px] font-semibold">{item.label}</span>
				</button>
			{:else}
				<button
					type="button"
					aria-current={active === item.value ? 'page' : undefined}
					class={cn(
						'flex flex-col items-center gap-[3px] text-13 leading-[18px] transition-transform duration-100 active:scale-95',
						active === item.value
							? 'font-semibold text-green-700'
							: 'font-normal text-ink-2'
					)}
					onclick={() => onNavigate?.(item.value)}
				>
					<NavIcon name={item.value} size={30} />
					{item.label}
				</button>
			{/if}
		{/each}
	</nav>
</div>
