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
</script>

<div
	role="tablist"
	aria-label={ariaLabel}
	class={cn('inline-flex h-12 w-full items-center gap-1 rounded-pill bg-surface-fill p-1', className)}
>
	{#each items as item (item.value)}
		<button
			type="button"
			role="tab"
			aria-selected={value === item.value}
			class={cn(
				'inline-flex h-10 min-w-0 flex-1 items-center justify-center rounded-pill px-2 text-15 transition-[color,background-color,transform] duration-150 active:scale-[0.98]',
				value === item.value
					? 'bg-white font-semibold text-green-700 shadow-segment'
					: 'bg-transparent font-normal text-ink-4'
			)}
			onclick={() => select(item.value)}
		>
			<span class="truncate">{item.label}</span>
		</button>
	{/each}
</div>
