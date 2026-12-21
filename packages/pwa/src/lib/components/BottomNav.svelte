<script lang="ts">
	import { navigatePrimaryPage } from '#lib/kernel/navigation/app-navigation';
	import { cn } from '#lib/utils/cn';
	import { page } from '$app/state';
	import Icon from './Icon.svelte';
	import NavIcon from './NavIcon.svelte';
	import type { NavValue } from './types';

	interface Props {
		active?: NavValue;
		fixed?: boolean;
		onNavigate?: (value: NavValue) => void;
		class?: string;
	}

	let { active, fixed = true, onNavigate, class: className = '' }: Props = $props();

	const items: { value: NavValue; label: string; href: string }[] = [
		{ value: 'trang-chu', label: 'Trang chủ', href: '/home' },
		{ value: 'ai', label: 'Hỏi AI', href: '/voice' },
		{ value: 'ho-so', label: 'Hồ sơ sản xuất', href: '/farm' },
	];

	function activeFromPath(pathname: string): NavValue | undefined {
		if (pathname === '/home' || pathname.startsWith('/home/')) return 'trang-chu';
		if (pathname === '/voice' || pathname.startsWith('/voice/') || pathname === '/ai') return 'ai';
		if (pathname === '/farm' || pathname.startsWith('/farm/')) return 'ho-so';
		return undefined;
	}

	const current = $derived(active ?? activeFromPath(page.url.pathname));

	function select(item: { value: NavValue; href: string }): void {
		if (onNavigate) {
			onNavigate(item.value);
			return;
		}
		if (current === item.value) {
			window.scrollTo({ top: 0 });
			return;
		}
		navigatePrimaryPage(item.href);
	}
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
					aria-label={item.label}
					aria-current={current === item.value ? 'page' : undefined}
					class="mx-auto flex h-12 min-w-[88px] items-center justify-center gap-1.5 self-start rounded-pill bg-green-action px-4 text-white shadow-cta-ai transition-transform duration-100 active:scale-95 active:brightness-95"
					onclick={() => select(item)}
				>
					<Icon name="nhan-dien" size={24} strokeWidth={2} />
					<span class="text-13 leading-[18px] font-semibold">{item.label}</span>
				</button>
			{:else}
				<button
					type="button"
					aria-label={item.label}
					aria-current={current === item.value ? 'page' : undefined}
					class={cn(
						'flex flex-col items-center gap-[3px] text-13 leading-[18px] transition-transform duration-100 active:scale-95',
						current === item.value
							? 'font-semibold text-green-700'
							: 'font-normal text-ink-2'
					)}
					onclick={() => select(item)}
				>
					<NavIcon name={item.value as 'trang-chu' | 'ho-so'} size={30} />
					{item.label}
				</button>
			{/if}
		{/each}
	</nav>
</div>
