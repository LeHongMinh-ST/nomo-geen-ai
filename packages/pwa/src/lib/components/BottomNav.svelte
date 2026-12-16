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
		{ value: 'hoi-dap', label: 'Hỏi đáp' },
		{ value: 'ai', label: 'Bấm và nói' },
		{ value: 'tin-tuc', label: 'Tin tức' },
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
		class="pointer-events-auto absolute inset-x-0 bottom-0 grid h-[calc(88px+env(safe-area-inset-bottom,0px))] grid-cols-5 rounded-t-[22px] bg-white pt-2.5 pb-[env(safe-area-inset-bottom,0px)] shadow-nav-strong"
	>
		{#each items as item (item.value)}
			{#if item.value === 'ai'}
				<button
					type="button"
					aria-current={active === 'ai' ? 'page' : undefined}
					class={cn(
						'flex flex-col items-center gap-[3px] pt-[38px] text-13 leading-[18px] transition-transform duration-100 active:scale-95',
						active === 'ai' ? 'font-medium text-green-700' : 'font-normal text-ink-2'
					)}
					onclick={() => onNavigate?.('ai')}
				>
					{item.label}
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

	<button
		type="button"
		aria-label="Bấm và nói"
		class="pointer-events-auto absolute top-0 left-1/2 flex size-16 -translate-x-1/2 items-center justify-center rounded-pill bg-green-action text-white shadow-cta-ai transition-transform duration-100 active:scale-95 active:brightness-95"
		onclick={() => onNavigate?.('ai')}
	>
		<Icon name="mic" size={30} strokeWidth={2} />
	</button>
</div>
