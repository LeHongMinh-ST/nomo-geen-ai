<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import Card from '#lib/components/Card.svelte';
	import { captureCopy } from '../constants';
	import type { OfflineQueueItem } from '../types';

	interface Props {
		items: OfflineQueueItem[];
		title?: string;
		emptyText?: string;
		discardLabel?: string;
		viewScheduleLabel?: string;
		undoLabel?: string;
		onRetry?: (id: string) => void;
		onDiscard?: (id: string) => void;
		onViewSchedule?: (id: string) => void;
		onUndo?: (id: string) => void;
		class?: string;
	}

	let {
		items,
		title = 'Đang chờ mạng',
		emptyText = 'Không có bản ghi nào đang chờ đồng bộ.',
		discardLabel = captureCopy.actions.cancel,
		viewScheduleLabel = captureCopy.actions.viewSchedule,
		undoLabel = captureCopy.actions.undo,
		onRetry,
		onDiscard,
		onViewSchedule,
		onUndo,
		class: className = ''
	}: Props = $props();

	const statusLabel = captureCopy.queueStatus;

	function badgeTone(status: OfflineQueueItem['status']) {
		if (status === 'failed') return 'danger' as const;
		if (status === 'saved') return 'safe' as const;
		if (status === 'transcribed') return 'info' as const;
		if (status === 'transcribing' || status === 'syncing') return 'info' as const;
		return 'warn' as const;
	}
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
						<Badge compact tone={badgeTone(item.status)}>
							{statusLabel[item.status]}
						</Badge>
					</div>
					<div class="flex flex-wrap gap-2">
						{#if (item.status === 'failed' || item.status === 'pending') && onRetry}
							<Button variant="tonal-blue" size="m" onclick={() => onRetry?.(item.id)}>
								{captureCopy.actions.retry}
							</Button>
						{/if}
						{#if (item.status === 'pending' || item.status === 'failed' || item.status === 'transcribing') && onDiscard}
							<Button variant="tonal-green" size="m" onclick={() => onDiscard?.(item.id)}>
								{discardLabel}
							</Button>
						{/if}
						{#if (item.status === 'transcribed' || item.status === 'saved') && onViewSchedule}
							<Button variant="tonal-green" size="m" onclick={() => onViewSchedule?.(item.id)}>
								{viewScheduleLabel}
							</Button>
						{/if}
						{#if item.status === 'saved' && onUndo}
							<Button variant="tonal-blue" size="m" onclick={() => onUndo?.(item.id)}>
								{undoLabel}
							</Button>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="m-0 type-body text-ink-2">{emptyText}</p>
	{/if}
</Card>
