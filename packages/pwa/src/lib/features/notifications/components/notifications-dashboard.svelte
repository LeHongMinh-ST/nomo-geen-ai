<script lang="ts">
	import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
	import { Icon, StatusEdge } from '#lib/components';
	import PullToRefresh from '#lib/components/PullToRefresh.svelte';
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
		notificationDestination,
		notificationsForTab,
		notificationsFromApi,
		unreadCountForTab,
	} from '../model';
	import {
		deleteAllNotificationsMutationOptions,
		markAllNotificationsReadMutationOptions,
		markNotificationReadMutationOptions,
		notificationsQueryOptions,
	} from '../queries';

	let activeTab = $state<NotificationTab>('all');
	let tabDirection = $state<'next' | 'prev'>('next');
	let hasSwitchedTabs = $state(false);

	const queryClient = useQueryClient();
	const householdId = $derived(authState.session?.household.householdId ?? null);
	const notificationsQuery = createQuery(() => notificationsQueryOptions(householdId));
	const refresh = () => notificationsQuery.refetch();
	const markReadMutation = createMutation(() =>
		markNotificationReadMutationOptions(queryClient, householdId),
	);
	const markAllMutation = createMutation(() =>
		markAllNotificationsReadMutationOptions(queryClient, householdId),
	);
	const deleteAllMutation = createMutation(() =>
		deleteAllNotificationsMutationOptions(queryClient, householdId),
	);

	const notifications = $derived<NotificationEntry[]>(
		notificationsQuery.data ? notificationsFromApi(notificationsQuery.data) : [],
	);
	const visibleNotifications = $derived(notificationsForTab(notifications, activeTab));
	const hasUnread = $derived(unreadCountForTab(notifications, activeTab) > 0);
	const hasItems = $derived(visibleNotifications.length > 0);
	const mutationError = $derived(
		markReadMutation.isError
			? apiErrorMessage(markReadMutation.error)
			: markAllMutation.isError
				? apiErrorMessage(markAllMutation.error)
				: deleteAllMutation.isError
					? apiErrorMessage(deleteAllMutation.error)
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
		markAllMutation.mutate(activeTab);
	}

	function clearNotifications(): void {
		if (!hasItems || deleteAllMutation.isPending) return;
		deleteAllMutation.mutate(activeTab);
	}

	function openNotification(item: NotificationEntry): void {
		if (item.unread) {
			markReadMutation.mutate(item.id);
		}
		const destination = notificationDestination(item);
		if (!destination) return;
		const suffix = destination.query ? `?${destination.query}` : '';
		void goto(`${resolve(destination.route)}${suffix}`);
	}
</script>

<svelte:head>
	<title>{notificationsCopy.metaTitle}</title>
	<meta name="description" content={notificationsCopy.metaDescription} />
</svelte:head>

<div
	class="ng-frame ng-frame--fixed"
	style="background: #F6F9F7; color: #10261A"
>
	<StatusEdge color="#EEF7FC" />
	<header
		style="position: absolute; left: 0; right: 0; top: 0; z-index: 3; padding: 48px 16px 10px; background: linear-gradient(180deg, #EEF7FC 0%, #F6F9F7 100%)"
	>
		<div style="display: flex; align-items: center; gap: 8px">
			<button
				type="button"
				aria-label={notificationsCopy.backLabel}
				onclick={() => goBack(resolve(notificationRoutes.home))}
				style="width: 44px; height: 44px; border-radius: 999px; border: none; background: #FFFFFF; box-shadow: 0 1px 3px rgba(16,38,26,0.08); display: flex; align-items: center; justify-content: center; color: #10261A; cursor: pointer"
			>
				<Icon name="arrow-left" size={22} strokeWidth={1.85} />
			</button>
			<h1 style="flex: 1; margin: 0; font-size: 21px; line-height: 28px; font-weight: 600">
				{notificationsCopy.headerTitle}
			</h1>
			<button
				type="button"
				aria-label={notificationsCopy.settingsLabel}
				onclick={() => void goto(resolve(notificationRoutes.settings))}
				style="width: 44px; height: 44px; border-radius: 999px; border: none; background: #FFFFFF; box-shadow: 0 1px 3px rgba(16,38,26,0.08); display: flex; align-items: center; justify-content: center; color: #1B7A34; cursor: pointer"
			>
				<Icon name="cai-dat" size={20} strokeWidth={1.7} />
			</button>
		</div>

		<div
			role="tablist"
			aria-label={notificationsCopy.tabsLabel}
			style="margin-top: 12px; padding: 4px; border-radius: 999px; background: #FFFFFF; border: 1.5px solid #E1EEE5; display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; box-sizing: border-box"
		>
			{#each notificationTabs as tab (tab.value)}
				{@const selected = activeTab === tab.value}
				{@const count = tabUnread(tab.value)}
				<button
					type="button"
					role="tab"
					aria-selected={selected}
					onclick={() => selectTab(tab.value)}
					style="height: 40px; padding: 0; border-radius: 999px; border: none; background: {selected
						? '#E4F5E8'
						: 'transparent'}; color: {selected
						? '#1B7A34'
						: '#5F6F66'}; font-size: 15px; font-weight: {selected
						? 600
						: 400}; display: flex; align-items: center; justify-content: center; gap: 6px; cursor: pointer"
				>
					<span>{tab.label}</span>
					{#if !selected && tab.value !== 'all' && count > 0}
						<span
							style="min-width: 20px; height: 20px; padding: 0 6px; box-sizing: border-box; border-radius: 999px; background: #E5484D; color: #FFFFFF; font-size: 12px; font-weight: 700; display: flex; align-items: center; justify-content: center"
						>
							{count}<span class="sr-only"> chưa đọc</span>
						</span>
					{/if}
				</button>
			{/each}
		</div>
	</header>

	<main
		class="ng-scroll"
		style="position: absolute; left: 0; right: 0; top: 164px; bottom: 0; overflow-y: auto; scrollbar-width: none; padding: 4px 16px 32px; box-sizing: border-box"
	>
		<PullToRefresh onRefresh={refresh} />
		{#if hasItems}
			<div style="display: flex; justify-content: space-between; align-items: center">
				<button
					type="button"
					disabled={!hasUnread || markAllMutation.isPending}
					onclick={markNotificationsRead}
					style="min-height: 44px; padding: 0; border: none; background: transparent; color: #1B7A34; font-size: 15px; display: flex; align-items: center; gap: 6px; cursor: pointer"
				>
					<svg
						aria-hidden="true"
						width="18"
						height="18"
						viewBox="0 0 24 24"
						fill="none"
						stroke="#1B7A34"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
					>
						<path d="M18 6 7 17l-5-5 M22 10l-7.5 7.5L13 16"></path>
					</svg>{notificationsCopy.markAllRead}
				</button>
				<button
					type="button"
					disabled={visibleNotifications.length === 0 || deleteAllMutation.isPending}
					onclick={clearNotifications}
					style="min-height: 44px; padding: 0; border: none; background: transparent; color: #D92D2D; font-size: 15px; display: flex; align-items: center; gap: 6px; cursor: pointer"
				>
					<svg
						aria-hidden="true"
						width="18"
						height="18"
						viewBox="0 0 24 24"
						fill="none"
						stroke="#D92D2D"
						stroke-width="1.9"
						stroke-linecap="round"
						stroke-linejoin="round"
					>
						<path
							d="M3 6h18 M8 6V4h8v2 M6 6l1 14a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-14 M10 11v6 M14 11v6"
						></path>
					</svg>{deleteAllMutation.isPending
						? notificationsCopy.clearing
						: notificationsCopy.clearAll}
				</button>
			</div>
		{/if}

		{#if mutationError}
			<div
				role="alert"
				style="display: flex; align-items: flex-start; gap: 10px; margin-top: 12px; padding: 12px 14px; border-radius: 16px; background: #FDEEEE; color: #8A2C2C; font-size: 13px; line-height: 1.45"
			>
				<Icon name="alert-circle" size={18} strokeWidth={1.9} />
				<div>
					<div style="font-weight: 600">{notificationsCopy.updateErrorTitle}</div>
					<div style="margin-top: 2px; font-weight: 400; line-height: 1.4">{mutationError}</div>
				</div>
			</div>
		{/if}

		<div
			role="tabpanel"
			aria-label={notificationTabs.find((tab) => tab.value === activeTab)?.label ?? ''}
			style="margin-top: {hasItems ? '4px' : '0'}"
		>
			{#key activeTab}
				<div
					class={cn(
						hasSwitchedTabs &&
							(tabDirection === 'next' ? 'animate-tab-in-next' : 'animate-tab-in-prev'),
					)}
					style="display: flex; flex-direction: column; gap: 10px"
				>
					{#if notificationsQuery.isPending}
						<div role="status" aria-label={notificationsCopy.loading} style="display: flex; flex-direction: column; gap: 10px">
							<p style="margin: 0; font-size: 15px; line-height: 22px; color: #5F6F66">
								{notificationsCopy.loading}
							</p>
							<div style="height: 96px; border-radius: 20px; background: #FFFFFF; border: 1.5px solid #E1EEE5"></div>
							<div style="height: 96px; border-radius: 20px; background: #FFFFFF; border: 1.5px solid #E1EEE5"></div>
						</div>
					{:else if notificationsQuery.isError}
						<div
							role="alert"
							style="padding: 24px 18px; display: flex; flex-direction: column; align-items: center; gap: 10px; text-align: center"
						>
							<span
								style="display: flex; align-items: center; justify-content: center; width: 56px; height: 56px; border-radius: 50%; background: #EEF7E8; color: #3F7D3A"
							>
								<Icon name="alert-circle" size={26} strokeWidth={1.8} />
							</span>
							<h2 style="margin: 0; font-size: 18px; font-weight: 600">
								{notificationsCopy.errorTitle}
							</h2>
							<p style="margin: 0; font-size: 15px; line-height: 22px; color: #5F6F66">
								{apiErrorMessage(notificationsQuery.error)}
							</p>
							<button
								type="button"
								onclick={() => void notificationsQuery.refetch()}
								style="height: 40px; padding: 0 16px; border-radius: 999px; border: none; background: #1E8B3C; color: #FFFFFF; font-size: 15px; font-weight: 500; cursor: pointer"
							>
								{notificationsCopy.retry}
							</button>
						</div>
					{:else if !hasItems}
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
								<path
									d="M68 102a12 12 0 0 0 24 0"
									fill="#FFFFFF"
									stroke="#9ED9B0"
									stroke-width="3"
								></path>
								<path
									d="M80 22v-8"
									stroke="#9ED9B0"
									stroke-width="3"
									stroke-linecap="round"
								></path>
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
							<b style="font-size: 18px; font-weight: 600">{notificationsCopy.emptyTitle}</b>
							<span style="font-size: 15px; line-height: 22px; color: #5F6F66; max-width: 270px">
								{notificationsCopy.emptyDescription}
							</span>
						</div>
					{:else}
						{#each visibleNotifications as item (item.id)}
							<div
								style="padding: 14px; border-radius: 20px; background: {item.unread
									? '#F3FAF4'
									: '#FFFFFF'}; border: 1.5px solid {item.unread
									? '#BFE3C8'
									: '#E1EEE5'}; box-shadow: 0 1px 2px rgba(16,38,26,0.04)"
							>
								<button
									type="button"
									aria-label={`${notificationsCopy.openNotification}: ${item.title}`}
									onclick={() => openNotification(item)}
									style="display: flex; gap: 12px; width: 100%; padding: 0; border: none; background: transparent; text-align: left; color: #10261A; cursor: pointer"
								>
									<span
										style="width: 44px; height: 44px; border-radius: 14px; background: #FFFFFF; box-shadow: inset 0 0 0 1.5px #D6EEDC; display: flex; align-items: center; justify-content: center; flex-shrink: 0; color: #1B7A34"
									>
										<Icon name={item.icon} size={22} strokeWidth={1.8} />
									</span>
									<span
										style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px"
									>
										<span style="display: flex; align-items: flex-start; gap: 8px">
											<b
												style="flex: 1; font-size: 16px; line-height: 22px; font-weight: {item.unread
													? 600
													: 500}"
											>
												{item.title}
											</b>
											{#if item.unread}
												<span
													style="margin-top: 7px; width: 9px; height: 9px; border-radius: 999px; background: #2E9E47; flex-shrink: 0"
												>
													<span class="sr-only">Chưa đọc</span>
												</span>
											{/if}
										</span>
										<span style="font-size: 15px; line-height: 22px; color: #5F6F66">
											{item.body}
										</span>
										<span style="font-size: 13px; color: #8A988F">{item.timeLabel}</span>
									</span>
								</button>
							</div>
						{/each}
					{/if}
				</div>
			{/key}
		</div>
	</main>
</div>
