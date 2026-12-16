<script lang="ts">
	import { cn } from '#lib/utils/cn';
	import NavIcon from './NavIcon.svelte';
	import type { NavIconName } from '#lib/icons/paths';

	type NavValue = NavIconName | 'ai';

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

	const items: { value: NavIconName; label: string }[] = [
		{ value: 'trang-chu', label: 'Trang chủ' },
		{ value: 'trang-trai', label: 'Trang trại' },
		{ value: 'cong-dong', label: 'Cộng đồng' },
		{ value: 'ca-nhan', label: 'Cá nhân' }
	];
</script>

<div
	class={cn(
		'relative z-40 safe-h-nav-shell w-full',
		fixed ? 'fixed bottom-0 left-1/2 max-w-[430px] -translate-x-1/2' : 'max-w-[430px]',
		className
	)}
>
	<nav
		aria-label="Điều hướng chính"
		class="safe-h-nav absolute inset-x-0 bottom-0 grid grid-cols-5 rounded-t-[24px] bg-white pt-3 shadow-nav"
	>
		{#each items.slice(0, 2) as item (item.value)}
			<button
				type="button"
				aria-current={active === item.value ? 'page' : undefined}
				class={cn(
					'flex flex-col items-center gap-1 type-caption transition-transform duration-100 active:scale-95',
					active === item.value ? 'font-medium text-green-600' : 'font-normal text-ink-2'
				)}
				onclick={() => onNavigate?.(item.value)}
			>
				<NavIcon name={item.value} size={30} />
				{item.label}
			</button>
		{/each}

		<button
			type="button"
			aria-current={active === 'ai' ? 'page' : undefined}
			class="flex flex-col items-center pt-9 type-caption font-medium text-green-700 transition-transform duration-100 active:scale-95"
			onclick={() => onNavigate?.('ai')}
		>
			Trợ lý AI
		</button>

		{#each items.slice(2) as item (item.value)}
			<button
				type="button"
				aria-current={active === item.value ? 'page' : undefined}
				class={cn(
					'flex flex-col items-center gap-1 type-caption transition-transform duration-100 active:scale-95',
					active === item.value ? 'font-medium text-green-600' : 'font-normal text-ink-2'
				)}
				onclick={() => onNavigate?.(item.value)}
			>
				<NavIcon name={item.value} size={30} />
				{item.label}
			</button>
		{/each}
	</nav>

	<button
		type="button"
		aria-label="Trợ lý AI"
		class="absolute top-0 left-1/2 flex size-[60px] -translate-x-1/2 items-center justify-center rounded-pill bg-green-action text-white shadow-cta-ai active:brightness-95"
		onclick={() => onNavigate?.('ai')}
	>
		<svg
			width="32"
			height="32"
			viewBox="0 0 32 32"
			fill="none"
			stroke="currentColor"
			stroke-width="1.75"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
			focusable="false"
		>
			<path
				d="M5 10V7a2 2 0 0 1 2-2h3 M22 5h3a2 2 0 0 1 2 2v3 M27 22v3a2 2 0 0 1-2 2h-3 M10 27H7a2 2 0 0 1-2-2v-3 M16 23v-7 M16 18c-3.5 0-5.5-2-5.5-5.5 3.5 0 5.5 2 5.5 5.5z M16 16c3 0 5-2 5-5-3 0-5 2-5 5z"
			/>
		</svg>
	</button>
</div>
