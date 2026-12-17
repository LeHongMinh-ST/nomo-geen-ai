<script lang="ts">
	import { cn } from '#lib/utils/cn';
	import type { SegmentItem } from './types';

	interface Props {
		items: SegmentItem[];
		value?: string;
		ariaLabel?: string;
		onchange?: (value: string) => void;
		class?: string;
	}

	let {
		items,
		value = $bindable(''),
		ariaLabel = 'Phân đoạn',
		onchange,
		class: className = ''
	}: Props = $props();

	function select(next: string) {
		value = next;
		onchange?.(next);
	}

	const activeIndex = $derived(
		Math.max(
			0,
			items.findIndex((item) => item.value === value)
		)
	);
	const thumbWidth = $derived(
		items.length > 0 ? `calc((100% - ${8 + 4 * (items.length - 1)}px) / ${items.length})` : '0px'
	);
	const thumbOffset = $derived(
		`translate3d(calc(${activeIndex * 100}% + ${activeIndex * 4}px), 0, 0)`
	);
</script>

<div
	role="tablist"
	aria-label={ariaLabel}
	class={cn(
		'relative inline-flex h-12 w-full items-center gap-1 overflow-hidden rounded-pill bg-surface-fill p-1',
		className
	)}
>
	{#if items.length > 0}
		<span
			aria-hidden="true"
			class="tab-indicator pointer-events-none absolute top-1 bottom-1 left-1 rounded-pill bg-white shadow-segment"
			style:width={thumbWidth}
			style:transform={thumbOffset}
		></span>
	{/if}
	{#each items as item (item.value)}
		<button
			type="button"
			role="tab"
			aria-selected={value === item.value}
			class={cn(
				'relative z-10 inline-flex h-10 min-w-0 flex-1 items-center justify-center rounded-pill bg-transparent px-2 text-15 transition-[color,transform] duration-200 active:scale-[0.98]',
				value === item.value
					? 'font-semibold text-green-700'
					: 'font-normal text-ink-4 active:text-ink-2'
			)}
			onclick={() => select(item.value)}
		>
			<span class="truncate">{item.label}</span>
		</button>
	{/each}
</div>
