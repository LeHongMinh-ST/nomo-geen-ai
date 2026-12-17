<script lang="ts">
	import { Button, EmptyState, ErrorState, Icon, InlineBanner, SkeletonRow } from '#lib/components';
	import { cn } from '#lib/utils/cn';
	import { notificationComponentsCopy } from '../constants';
	import type { NotificationEntry } from '../model';
	import type { NotificationTabOption } from '../types';
	import NotificationFilterTabs from './NotificationFilterTabs.svelte';
	import NotificationListItem from './NotificationItem.svelte';

	interface Props {
		items?: NotificationEntry[];
		tabs?: readonly NotificationTabOption[];
		activeTab?: string;
		loading?: boolean;
		error?: string;
		offline?: boolean;
		disabled?: boolean;
		markingAll?: boolean;
		clearing?: boolean;
		markingId?: string;
		hasUnread?: boolean;
		showHeaderActions?: boolean;
		emptyTitle?: string;
		emptyDescription?: string;
		class?: string;
		onTabChange?: (value: string) => void;
		onOpen?: (item: NotificationEntry) => void;
		onMarkRead?: (item: NotificationEntry) => void;
		onMarkAllRead?: () => void;
		onClear?: () => void;
		onRetry?: () => void;
	}

	let {
		items = [],
		tabs = [],
		activeTab = $bindable('all'),
		loading = false,
		error,
		offline = false,
		disabled = false,
		markingAll = false,
		clearing = false,
		markingId = '',
		hasUnread,
		showHeaderActions = true,
		emptyTitle = notificationComponentsCopy.center.emptyTitle,
		emptyDescription = notificationComponentsCopy.center.emptyDescription,
		class: className = '',
		onTabChange,
		onOpen,
		onMarkRead,
		onMarkAllRead,
		onClear,
		onRetry
	}: Props = $props();

	const copy = notificationComponentsCopy.center;
	const unreadPresent = $derived(hasUnread ?? items.some((item) => item.unread));
	const busy = $derived(disabled || markingAll || clearing);
</script>

<section class={cn('flex flex-col gap-3', className)} aria-label="Trung tâm thông báo">
	{#if tabs.length > 0}
		<NotificationFilterTabs
			{tabs}
			value={activeTab}
			{disabled}
			onselect={(value) => {
				activeTab = value;
				onTabChange?.(value);
			}}
		/>
	{/if}

	{#if offline}
		<InlineBanner tone="warn" description={copy.offline} />
	{/if}
	{#if error}
		<ErrorState
			title={copy.errorTitle}
			description={error}
			actionLabel={onRetry ? copy.retry : undefined}
			onAction={onRetry}
		/>
	{:else}
		{#if showHeaderActions}
			<div class="flex items-center justify-between gap-2">
				<Button
					variant="tonal-green"
					size="m"
					loading={markingAll}
					disabled={busy || !unreadPresent || !onMarkAllRead}
					onclick={() => !busy && onMarkAllRead?.()}
				>
					<Icon name="check" size={17} strokeWidth={2} />
					{markingAll ? copy.markingAll : copy.markAllRead}
				</Button>
				<Button
					variant="danger"
					size="m"
					loading={clearing}
					disabled={busy || items.length === 0 || !onClear}
					onclick={() => !busy && onClear?.()}
				>
					<Icon name="trash" size={17} strokeWidth={1.85} />
					{clearing ? copy.clearing : copy.clearAll}
				</Button>
			</div>
		{/if}

		{#if loading}
			<div class="flex flex-col gap-3" role="status" aria-label={copy.loading}>
				<p class="m-0 type-caption text-ink-2">{copy.loading}</p>
				<SkeletonRow />
				<SkeletonRow />
			</div>
		{:else if items.length === 0}
			<EmptyState title={emptyTitle} description={emptyDescription} />
		{:else}
			<div class="flex flex-col gap-3">
				{#each items as item (item.id)}
					<NotificationListItem
						{item}
						disabled={disabled}
						marking={markingId === item.id}
						onopen={onOpen}
						onmarkRead={onMarkRead}
					/>
				{/each}
			</div>
		{/if}
	{/if}
</section>
