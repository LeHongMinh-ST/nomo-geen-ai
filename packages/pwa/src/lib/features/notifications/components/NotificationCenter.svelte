<script lang="ts">
	import { ErrorState, Icon, InlineBanner } from '#lib/components';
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

<section
	class={cn('flex flex-col gap-3', className)}
	aria-label={copy.sectionLabel}
	style="display: flex; flex-direction: column; gap: 12px"
>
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
			<div style="display: flex; justify-content: space-between; align-items: center">
				<button
					type="button"
					disabled={busy || !unreadPresent || !onMarkAllRead}
					onclick={() => !busy && onMarkAllRead?.()}
					style="min-height: 44px; padding: 0; border: none; background: transparent; color: #1B7A34; font-size: 15px; display: flex; align-items: center; gap: 6px; cursor: pointer; opacity: {busy ||
					!unreadPresent ||
					!onMarkAllRead
						? 0.45
						: 1}"
				>
					<Icon name="check" size={18} strokeWidth={2} />
					{markingAll ? copy.markingAll : copy.markAllRead}
				</button>
				<button
					type="button"
					disabled={busy || items.length === 0 || !onClear}
					onclick={() => !busy && onClear?.()}
					style="min-height: 44px; padding: 0; border: none; background: transparent; color: #D92D2D; font-size: 15px; display: flex; align-items: center; gap: 6px; cursor: pointer; opacity: {busy ||
					items.length === 0 ||
					!onClear
						? 0.45
						: 1}"
				>
					<Icon name="trash" size={18} strokeWidth={1.9} />
					{clearing ? copy.clearing : copy.clearAll}
				</button>
			</div>
		{/if}

		{#if loading}
			<div role="status" aria-label={copy.loading} style="display: flex; flex-direction: column; gap: 10px">
				<p style="margin: 0; font-size: 15px; line-height: 22px; color: #5F6F66">{copy.loading}</p>
				<div style="height: 96px; border-radius: 20px; background: #FFFFFF; border: 1.5px solid #E1EEE5"></div>
				<div style="height: 96px; border-radius: 20px; background: #FFFFFF; border: 1.5px solid #E1EEE5"></div>
			</div>
		{:else if items.length === 0}
			<div
				style="padding-top: 110px; display: flex; flex-direction: column; align-items: center; gap: 10px; text-align: center"
			>
				<svg aria-hidden="true" width="160" height="140" viewBox="0 0 160 140">
					<ellipse cx="80" cy="126" rx="56" ry="8" fill="#EAF4FB"></ellipse>
					<path
						d="M80 22a30 30 0 0 1 30 30v22c0 9 6 15 10 19H40c4-4 10-10 10-19V52a30 30 0 0 1 30-30z"
						fill="#E4F5E8"
						stroke="#9ED9B0"
						stroke-width="3"
					></path>
					<path d="M68 102a12 12 0 0 0 24 0" fill="#FFFFFF" stroke="#9ED9B0" stroke-width="3"></path>
					<path d="M80 22v-8" stroke="#9ED9B0" stroke-width="3" stroke-linecap="round"></path>
					<path d="M104 40c0-9 6-15 15-15 0 9-6 15-15 15z" fill="#5FAF4E"></path>
					<path
						d="M66 60l7 7 15-15"
						stroke="#5FAF4E"
						stroke-width="4"
						fill="none"
						stroke-linecap="round"
						stroke-linejoin="round"
					></path>
				</svg>
				<b style="font-size: 18px; font-weight: 600">{emptyTitle}</b>
				<span style="font-size: 15px; line-height: 22px; color: #5F6F66; max-width: 270px">
					{emptyDescription}
				</span>
			</div>
		{:else}
			<div style="display: flex; flex-direction: column; gap: 10px">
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
