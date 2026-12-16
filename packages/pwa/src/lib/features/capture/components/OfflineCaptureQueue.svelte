<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import Card from '#lib/components/Card.svelte';
	import type { OfflineQueueItem } from '../types';

	interface Props {
		items: OfflineQueueItem[];
		title?: string;
		emptyText?: string;
		onRetry?: (id: string) => void;
		onDiscard?: (id: string) => void;
		class?: string;
	}

	let {
		items,
		title = 'Đang chờ mạng',
		emptyText = 'Không có bản ghi nào đang chờ đồng bộ.',
		onRetry,
		onDiscard,
		class: className = ''
	}: Props = $props();

	const statusLabel = {
		pending: 'Chờ mạng',
		syncing: 'Đang đồng bộ',
		failed: 'Lỗi đồng bộ'
	} as const;
</script>

<Card class={`flex flex-col gap-3 ${className}`}>
	<div class="flex items-center justify-between gap-2">
		<h3 class="type-card-title m-0 text-ink">{title}</h3>
		{#if items.length}<span class="type-caption text-ink-2">{items.length} mục</span>{/if}
	</div>
	{#if items.length}
		<ul class="m-0 flex list-none flex-col gap-2 p-0">
			{#each items as item (item.id)}
				<li class="flex flex-col gap-2 rounded-block border border-line-soft bg-surface-tint p-3">
					<div class="flex items-start justify-between gap-2">
						<div class="flex min-w-0 flex-1 flex-col gap-0.5">
							<span class="text-15 font-medium text-ink">{item.label}</span>
							{#if item.detail}<span class="type-caption text-ink-2">{item.detail}</span>{/if}
						</div>
						<Badge
							compact
							tone={item.status === 'failed' ? 'danger' : item.status === 'syncing' ? 'info' : 'warn'}
						>
							{statusLabel[item.status]}
						</Badge>
					</div>
					<div class="flex flex-wrap gap-2">
						{#if item.status === 'failed' && onRetry}
							<Button variant="tonal-blue" size="m" onclick={() => onRetry?.(item.id)}>Thử lại</Button>
						{/if}
						{#if onDiscard}
							<Button variant="tonal-green" size="m" onclick={() => onDiscard?.(item.id)}>Xóa</Button>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="m-0 type-body text-ink-2">{emptyText}</p>
	{/if}
</Card>
