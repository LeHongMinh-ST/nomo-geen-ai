<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import SearchField from '#lib/components/SearchField.svelte';
	import SkeletonRow from '#lib/components/SkeletonRow.svelte';
	import type { ChatHistoryItem } from '../types';

	interface Props {
		items: ChatHistoryItem[];
		loading?: boolean;
		searchable?: boolean;
		emptyTitle?: string;
		emptyDescription?: string;
		onselect?: (item: ChatHistoryItem) => void;
		class?: string;
	}

	let {
		items,
		loading = false,
		searchable = false,
		emptyTitle = 'Chưa có lịch sử hỏi đáp',
		emptyDescription = 'Những câu bạn hỏi Trợ lý AI sẽ được lưu tại đây.',
		onselect,
		class: className = ''
	}: Props = $props();

	let query = $state('');
	const filtered = $derived(
		query.trim()
			? items.filter((item) =>
					`${item.title} ${item.preview ?? ''} ${item.contextLabel ?? ''}`
						.toLowerCase()
						.includes(query.trim().toLowerCase())
				)
			: items
	);
</script>

<div class={`flex flex-col gap-3 ${className}`}>
	{#if searchable}
		<SearchField bind:value={query} placeholder="Tìm câu hỏi đã hỏi" />
	{/if}
	{#if loading}
		<div class="flex flex-col gap-2">
			<SkeletonRow />
			<SkeletonRow />
		</div>
	{:else if filtered.length}
		<ul class="m-0 flex list-none flex-col gap-2 p-0">
			{#each filtered as item (item.id)}
				<li>
					<button
						type="button"
						class="flex w-full items-start gap-3 rounded-card border border-line-soft bg-white p-3 text-left text-ink transition-colors active:bg-surface-tint"
						onclick={() => onselect?.(item)}
					>
						<span class="flex size-10 shrink-0 items-center justify-center rounded-pill bg-mint-50 text-green-700">
							<Icon name="history" size={20} strokeWidth={1.75} />
						</span>
						<span class="flex min-w-0 flex-1 flex-col gap-0.5">
							<span class="truncate text-15 font-medium">{item.title}</span>
							{#if item.preview}<span class="line-clamp-2 type-caption text-ink-2">{item.preview}</span>{/if}
							<span class="flex flex-wrap gap-x-2 type-caption text-ink-2">
								{#if item.contextLabel}<span>{item.contextLabel}</span>{/if}
								{#if item.timestamp}<span>{item.timestamp}</span>{/if}
							</span>
						</span>
						<Icon name="chevron-right" size={18} strokeWidth={1.75} class="mt-1 shrink-0 text-ink-2" />
					</button>
				</li>
			{/each}
		</ul>
	{:else}
		<div class="rounded-card border-[1.5px] border-card-border bg-white p-4 text-center">
			<p class="m-0 text-15 font-medium text-ink">{emptyTitle}</p>
			<p class="m-0 mt-1 type-caption text-ink-2">{emptyDescription}</p>
		</div>
	{/if}
</div>
