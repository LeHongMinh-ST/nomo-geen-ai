<script lang="ts">
	import { cn } from '#lib/utils/cn';
	import type { ChartBar } from './types';

	interface Props {
		items: ChartBar[];
		title?: string;
		unit?: string;
		source?: string;
		class?: string;
	}

	let { items, title, unit, source, class: className = '' }: Props = $props();
	const max = $derived(Math.max(1, ...items.map((item) => item.value)));
	const fills: Record<NonNullable<ChartBar['tone']>, string> = {
		green: 'bg-green-action',
		blue: 'bg-blue-500',
		orange: 'bg-orange-500',
		red: 'bg-red-500',
		mint: 'bg-green-300'
	};
</script>

<figure class={cn('m-0 flex flex-col gap-2 rounded-card border-[1.5px] border-card-border bg-white p-4', className)}>
	<figcaption class="flex items-start justify-between gap-2">
		{#if title}<span class="text-16 font-medium text-ink">{title}</span>{/if}
		{#if unit}<span class="type-caption text-ink-2">{unit}</span>{/if}
	</figcaption>
	{#if items.length}
		<ul class="m-0 flex list-none flex-col gap-2.5 p-0">
			{#each items as item (item.label)}
				<li class="flex flex-col gap-1">
					<div class="flex items-center justify-between gap-2 type-caption text-ink-2">
						<span class="truncate">{item.label}</span>
						<span class="shrink-0 font-medium tabular-nums text-ink">{item.value}</span>
					</div>
					<span class="block h-3.5 w-full overflow-hidden rounded-pill bg-surface-fill">
						<span
							class={cn('block h-full rounded-pill transition-[width] duration-300', fills[item.tone ?? 'green'])}
							style={`width: ${Math.round((item.value / max) * 100)}%`}
						></span>
					</span>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="m-0 type-body text-ink-2">Chưa có dữ liệu</p>
	{/if}
	{#if source}<span class="type-caption text-ink-2">{source}</span>{/if}
</figure>
