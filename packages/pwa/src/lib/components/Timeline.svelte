<script lang="ts">
	import { cn } from '#lib/utils/cn';
	import Icon from './Icon.svelte';
	import type { TimelineItem, TimelineTone } from './types';

	interface Props {
		items: TimelineItem[];
		class?: string;
	}

	let { items, class: className = '' }: Props = $props();

	const toneClasses: Record<TimelineTone, string> = {
		done: 'border-mint-200 bg-mint-50 text-green-action',
		warn: 'border-orange-border bg-yellow-50 text-orange-ink',
		brand: 'border-green-action bg-green-action text-white',
		pending: 'border-handle bg-white text-ink-2'
	};
</script>

<ol class={cn('m-0 list-none p-0', className)}>
	{#each items as item, index (item.date + item.title)}
		<li class="grid grid-cols-[36px_minmax(0,1fr)] gap-3">
			<div class="flex flex-col items-center">
				<span
					class={cn(
						'flex size-8 shrink-0 items-center justify-center rounded-pill border',
						toneClasses[item.tone ?? 'done']
					)}
				>
					<Icon name={item.icon} size={16} strokeWidth={2} />
				</span>
				{#if index < items.length - 1}
					<span class="w-[1.5px] min-h-3.5 flex-1 bg-line" aria-hidden="true"></span>
				{/if}
			</div>
			<div class="flex flex-col gap-px pb-3.5">
				<span class="type-caption text-ink-2">{item.date}</span>
				<span class="text-15 font-medium text-ink">{item.title}</span>
				{#if item.description}
					<span class="type-caption text-ink-2">{item.description}</span>
				{/if}
			</div>
		</li>
	{/each}
</ol>
