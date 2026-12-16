<script lang="ts">
	import { untrack } from 'svelte';
	import { cn } from '#lib/utils/cn';
	import Icon from './Icon.svelte';
	import type { AccordionItem } from './types';

	interface Props {
		items: AccordionItem[];
		multiple?: boolean;
		initialOpen?: string[];
		class?: string;
	}

	let { items, multiple = false, initialOpen = [], class: className = '' }: Props = $props();
	let openIds = $state<string[]>(untrack(() => [...initialOpen]));

	function toggle(id: string) {
		if (multiple) {
			openIds = openIds.includes(id) ? openIds.filter((value) => value !== id) : [...openIds, id];
		} else {
			openIds = openIds.includes(id) ? [] : [id];
		}
	}
</script>

<div class={cn('flex flex-col overflow-hidden rounded-card border-[1.5px] border-card-border bg-white', className)}>
	{#each items as item, index (item.id)}
		{@const open = openIds.includes(item.id)}
		<div class={cn(index > 0 && 'border-t border-line-soft')}>
			<button
				type="button"
				aria-expanded={open}
				aria-controls={`accordion-${item.id}`}
				class="flex min-h-[52px] w-full items-center gap-3 bg-transparent px-4 text-left text-ink"
				onclick={() => toggle(item.id)}
			>
				<span class="flex-1 text-15 font-medium">{item.title}</span>
				<Icon
					name="chevron-down"
					size={18}
					strokeWidth={1.75}
					class={cn('shrink-0 text-ink-2 transition-transform', open && 'rotate-180')}
				/>
			</button>
			{#if open}
				<div id={`accordion-${item.id}`} class="px-4 pb-4 type-body text-ink-2">
					{item.content}
				</div>
			{/if}
		</div>
	{/each}
</div>
