<script lang="ts">
	import {
		Badge,
		BottomSheet,
		Button,
		EmptyState,
		Icon,
		InlineBanner,
		SkeletonRow
	} from '#lib/components';
	import type { IconName } from '#lib/icons/paths';
	import { cn } from '#lib/utils/cn';
	import { pwaComponentsCopy } from '../constants';
	import type { SyncEntryKind, SyncEntryStatus, SyncQueueEntry } from '../types';

	interface Props {
		open?: boolean;
		items?: SyncQueueEntry[];
		offline?: boolean;
		syncing?: boolean;
		loading?: boolean;
		error?: string;
		disabled?: boolean;
		class?: string;
		onRetry?: (id?: string) => void;
		onDiscard?: (id: string) => void;
		onSyncAll?: () => void;
	}

	let {
		open = $bindable(false),
		items = [],
		offline = false,
		syncing = false,
		loading = false,
		error,
		disabled = false,
		class: className = '',
		onRetry,
		onDiscard,
		onSyncAll
	}: Props = $props();

	const copy = pwaComponentsCopy.syncQueue;
	const kindIcons: Record<SyncEntryKind, IconName> = {
		voice: 'mic',
		log: 'nhat-ky',
		image: 'camera',
		other: 'clock'
	};
	const statusTones: Record<SyncEntryStatus, 'neutral' | 'info' | 'danger' | 'safe'> = {
		pending: 'neutral',
		syncing: 'info',
		failed: 'danger',
		synced: 'safe'
	};
	const actionable = $derived(items.some((item) => item.status !== 'synced'));
	const busy = $derived(disabled || syncing);
</script>

<BottomSheet
	bind:open
	title={copy.title}
	description={copy.description}
	class={cn('max-h-[85dvh]', className)}
>
	{#if offline}
		<InlineBanner tone="warn" description={copy.offline} />
	{/if}
	{#if error}
		<InlineBanner tone="danger" title={copy.errorTitle} description={error} />
	{/if}

	{#if loading}
		<div class="flex flex-col gap-2" role="status" aria-label={copy.loading}>
			<p class="m-0 type-caption text-ink-2">{copy.loading}</p>
			<SkeletonRow />
			<SkeletonRow />
		</div>
	{:else if items.length === 0}
		<EmptyState title={copy.emptyTitle} description={copy.emptyDescription} />
	{:else}
		<ul class="m-0 flex max-h-[45dvh] list-none flex-col gap-2 overflow-y-auto p-0">
			{#each items as item (item.id)}
				{@const kind = item.kind ?? 'other'}
				<li class="flex items-start gap-2.5 rounded-block border border-card-border-soft bg-surface-tint p-3">
					<span class="flex size-9 shrink-0 items-center justify-center rounded-icon-tile-sm border border-mint-200 bg-white text-green-700">
						<Icon name={kindIcons[kind]} size={18} strokeWidth={1.75} />
					</span>
					<div class="flex min-w-0 flex-1 flex-col gap-1">
						<div class="flex flex-wrap items-center gap-1.5">
							<span class="text-15 font-medium text-ink">{item.title}</span>
							<Badge tone={statusTones[item.status]} compact>
								{copy.statuses[item.status]}
							</Badge>
						</div>
						{#if item.subtitle}
							<p class="m-0 type-caption text-ink-2">{item.subtitle}</p>
						{/if}
						{#if item.error}
							<p class="m-0 type-caption text-red-ink">{item.error}</p>
						{/if}
						{#if item.updatedAtLabel}
							<p class="m-0 type-caption text-ink-2">{item.updatedAtLabel}</p>
						{/if}
						{#if item.status !== 'synced'}
							<div class="mt-1 flex flex-wrap gap-2">
								{#if onRetry}
									<Button
										variant="tonal-blue"
										size="m"
										disabled={busy || item.status === 'syncing'}
										onclick={() => onRetry?.(item.id)}
									>
										{copy.syncOne}
									</Button>
								{/if}
								{#if onDiscard}
									<Button
										variant="danger"
										size="m"
										disabled={busy || item.status === 'syncing'}
										onclick={() => onDiscard?.(item.id)}
									>
										{copy.discard}
									</Button>
								{/if}
							</div>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	{/if}

	{#if actionable && onSyncAll}
		<Button
			variant="primary"
			size="l"
			full
			loading={syncing}
			disabled={busy || offline || !onSyncAll}
			onclick={() => !busy && onSyncAll?.()}
		>
			{syncing ? copy.syncing : copy.syncAll}
		</Button>
	{/if}
</BottomSheet>
