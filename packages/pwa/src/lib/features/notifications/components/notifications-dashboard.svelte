<script lang="ts">
	import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
	import { EmptyState, ErrorState, Icon, InlineBanner, SkeletonRow } from '#lib/components';
	import { authState } from '#lib/features/auth';
	import { apiErrorMessage } from '#lib/kernel/api';
	import { goBack } from '#lib/kernel/navigation/app-navigation';
	import { cn } from '#lib/utils/cn';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { notificationRoutes, notificationsCopy, notificationTabs } from '../constants';
	import {
		type NotificationEntry,
		type NotificationTab,
		notificationsForTab,
		notificationsFromApi,
		unreadCountForTab,
	} from '../model';
	import {
		markAllNotificationsReadMutationOptions,
		markNotificationReadMutationOptions,
		notificationsQueryOptions,
	} from '../queries';

	let activeTab = $state<NotificationTab>('all');
	let tabDirection = $state<'next' | 'prev'>('next');
	let hasSwitchedTabs = $state(false);
	let cleared = $state(false);

	const queryClient = useQueryClient();
	const householdId = $derived(authState.session?.household.householdId ?? null);
	const notificationsQuery = createQuery(() => notificationsQueryOptions(householdId));
	const markReadMutation = createMutation(() =>
		markNotificationReadMutationOptions(queryClient, householdId),
	);
	const markAllMutation = createMutation(() =>
		markAllNotificationsReadMutationOptions(queryClient, householdId),
	);

	const notifications = $derived<NotificationEntry[]>(
		cleared || !notificationsQuery.data ? [] : notificationsFromApi(notificationsQuery.data),
	);
	const visibleNotifications = $derived(notificationsForTab(notifications, activeTab));
	const hasUnread = $derived(notifications.some((item) => item.unread));
	const activeTabIndex = $derived(
		Math.max(
			0,
			notificationTabs.findIndex((tab) => tab.value === activeTab),
		),
	);
	const tabIndicatorWidth = $derived(`${100 / Math.max(1, notificationTabs.length)}%`);
	const mutationError = $derived(
		markReadMutation.isError
			? apiErrorMessage(markReadMutation.error)
			: markAllMutation.isError
				? apiErrorMessage(markAllMutation.error)
				: '',
	);

	function selectTab(next: NotificationTab): void {
		if (next === activeTab) return;
		const fromIndex = notificationTabs.findIndex((tab) => tab.value === activeTab);
		const toIndex = notificationTabs.findIndex((tab) => tab.value === next);
		tabDirection = toIndex < fromIndex ? 'prev' : 'next';
		hasSwitchedTabs = true;
		activeTab = next;
	}

	function tabUnread(tab: NotificationTab): number {
		return unreadCountForTab(notifications, tab);
	}

	function markNotificationsRead(): void {
		if (!hasUnread || markAllMutation.isPending) return;
		markAllMutation.mutate();
	}

	function clearNotifications(): void {
		cleared = true;
	}

	function openNotification(item: NotificationEntry): void {
		if (item.unread && !markReadMutation.isPending) {
			markReadMutation.mutate(item.id);
		}
		if (item.caseId) {
			void goto(
				`${resolve(notificationRoutes.diagnosis)}?case=${encodeURIComponent(item.caseId)}`,
			);
		}
	}
</script>

<svelte:head>
	<title>{notificationsCopy.metaTitle}</title>
	<meta name="description" content={notificationsCopy.metaDescription} />
</svelte:head>

<div class="app-frame flex min-h-dvh flex-col bg-white">
	<header
		class="safe-top-header sticky top-0 z-30 bg-gradient-panel px-4 pb-0 shadow-lift-1"
	>
		<div class="grid grid-cols-[44px_minmax(0,1fr)_44px] items-center">
			<button
				type="button"
				aria-label={notificationsCopy.backLabel}
				class="flex size-11 items-center justify-center rounded-pill bg-transparent text-ink transition-transform active:scale-95 active:bg-white/45"
				onclick={() => goBack(resolve(notificationRoutes.home))}
			>
				<Icon name="arrow-left" size={22} strokeWidth={1.85} />
			</button>
			<h1 class="m-0 truncate text-center text-19 leading-7 font-semibold text-ink">
				{notificationsCopy.headerTitle}
			</h1>
			<span class="size-11" aria-hidden="true"></span>
		</div>

		<div
			role="tablist"
			aria-label={notificationsCopy.tabsLabel}
			class="relative mt-1 flex items-end"
		>
			{#each notificationTabs as tab (tab.value)}
				{@const count = tabUnread(tab.value)}
				<button
					type="button"
					role="tab"
					aria-selected={activeTab === tab.value}
					class={cn(
						'relative flex min-h-11 flex-1 items-center justify-center gap-1.5 px-1 pb-2.5 text-15 transition-colors duration-200',
						activeTab === tab.value
							? 'font-semibold text-green-700'
							: 'font-normal text-ink-2 active:text-ink',
					)}
					onclick={() => selectTab(tab.value)}
				>
					<span>{tab.label}</span>
					{#if tab.value !== 'all' && count > 0}
						<span
							class="inline-flex size-[21px] items-center justify-center rounded-pill bg-red-500 text-12 leading-none font-semibold text-white"
						>
							{count}<span class="sr-only"> chưa đọc</span>
						</span>
					{/if}
				</button>
			{/each}
			<span
				class="pointer-events-none absolute inset-x-0 bottom-0 block h-[3px]"
				aria-hidden="true"
			>
				<span
					class="tab-indicator block h-[3px]"
					style:width={tabIndicatorWidth}
					style:transform={`translate3d(${activeTabIndex * 100}%, 0, 0)`}
				>
					<span class="mx-3 block h-[3px] rounded-t-pill bg-green-action"></span>
				</span>
			</span>
		</div>
	</header>

	<main class="flex-1 pb-[calc(32px+env(safe-area-inset-bottom,0px))]">
		<div class="flex items-center justify-between px-4 pt-3.5">
			<button
				type="button"
				disabled={!hasUnread || markAllMutation.isPending}
				class="inline-flex min-h-11 items-center gap-2 bg-transparent text-15 font-medium text-green-700 transition-opacity disabled:opacity-45"
				onclick={markNotificationsRead}
			>
				<span class="relative inline-flex h-[18px] w-[22px] shrink-0" aria-hidden="true">
					<Icon name="check" size={16} strokeWidth={2} class="absolute top-0 left-0" />
					<Icon name="check" size={16} strokeWidth={2} class="absolute top-[2px] left-[5px]" />
				</span>
				{notificationsCopy.markAllRead}
			</button>
			<button
				type="button"
				disabled={visibleNotifications.length === 0}
				class="inline-flex min-h-11 items-center gap-1.5 bg-transparent text-15 font-medium text-red-500 transition-opacity disabled:opacity-45"
				onclick={clearNotifications}
			>
				<Icon name="trash" size={18} strokeWidth={1.85} />
				{notificationsCopy.clearAll}
			</button>
		</div>

		{#if mutationError}
			<div class="px-4 pt-2">
				<InlineBanner
					tone="danger"
					title={notificationsCopy.updateErrorTitle}
					description={mutationError}
				/>
			</div>
		{/if}

		<div
			role="tabpanel"
			aria-label={notificationTabs.find((tab) => tab.value === activeTab)?.label ?? ''}
			class="mt-2.5 px-4"
		>
			{#key activeTab}
				<div
					class={cn(
						'flex flex-col gap-3',
						hasSwitchedTabs &&
							(tabDirection === 'next' ? 'animate-tab-in-next' : 'animate-tab-in-prev'),
					)}
				>
					{#if notificationsQuery.isPending && !cleared}
						<div role="status" aria-label={notificationsCopy.loading} class="flex flex-col gap-3">
							<p class="m-0 text-14 text-ink-2">{notificationsCopy.loading}</p>
							<SkeletonRow />
							<SkeletonRow />
						</div>
					{:else if notificationsQuery.isError && !cleared}
						<ErrorState
							title={notificationsCopy.errorTitle}
							description={apiErrorMessage(notificationsQuery.error)}
							actionLabel={notificationsCopy.retry}
							onAction={() => void notificationsQuery.refetch()}
						/>
					{:else}
						{#each visibleNotifications as item (item.id)}
							<button
								type="button"
								class={cn(
									'relative flex w-full items-start gap-3 rounded-[20px] border-[1.5px] p-3.5 text-left transition-transform active:scale-[0.995]',
									item.unread
										? 'border-mint-200 bg-mint-50'
										: 'border-card-border-soft bg-white',
								)}
								onclick={() => openNotification(item)}
							>
								<span
									class="flex size-[52px] shrink-0 items-center justify-center rounded-icon-tile border border-mint-200 bg-white text-green-700 shadow-lift-sm"
									aria-hidden="true"
								>
									<Icon name={item.icon} size={24} strokeWidth={1.8} />
								</span>
								<span class="flex min-w-0 flex-1 flex-col">
									<span class="block pr-4 text-17 leading-[24px] font-semibold text-ink">
										{item.title}
									</span>
									<span class="mt-1 block text-15 leading-[22px] text-ink-2">{item.body}</span>
									<span class="mt-1.5 block text-13 leading-[18px] text-ink-2">
										{item.timeLabel}
									</span>
								</span>
								{#if item.unread}
									<span
										class="absolute top-4 right-4 size-2.5 rounded-pill bg-green-leaf"
										aria-hidden="true"
									></span>
								{/if}
							</button>
						{:else}
							<EmptyState
								title={notificationsCopy.emptyTitle}
								description={notificationsCopy.emptyDescription}
								class="mt-2"
							/>
						{/each}
					{/if}
				</div>
			{/key}
		</div>
	</main>
</div>
