<script lang="ts">
	import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
	import { Icon } from '#lib/components';
	import { authState } from '#lib/features/auth';
	import { apiErrorMessage } from '#lib/kernel/api';
	import { goBack } from '#lib/kernel/navigation/app-navigation';
	import { cn } from '#lib/utils/cn';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		notificationComponentsCopy,
		notificationRoutes,
		notificationsCopy,
		notificationTabs,
	} from '../constants';
	import {
		type NotificationCategory,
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
	const mutationError = $derived(
		markReadMutation.isError
			? apiErrorMessage(markReadMutation.error)
			: markAllMutation.isError
				? apiErrorMessage(markAllMutation.error)
				: '',
	);
	const categoryStyles: Record<NotificationCategory, string> = {
		weather: 'background:rgb(234,242,251);color:rgb(47,95,168);',
		qa: 'background:rgb(238,247,232);color:rgb(63,125,58);',
		reminder: 'background:rgb(255,246,214);color:rgb(138,90,0);',
		news: 'background:rgb(238,242,246);color:rgb(74,92,71);',
	};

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
		if (item.unread) {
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

<div class="ng-frame ng-notif-frame">
	<header class="ng-notif-head">
		<button
			type="button"
			aria-label={notificationsCopy.backLabel}
			class="ng-btn ng-notif-back"
			onclick={() => goBack(resolve(notificationRoutes.home))}
		>
			<Icon name="arrow-left" size={19} strokeWidth={2.2} />
		</button>
		<h1 class="ng-notif-title">{notificationsCopy.headerTitle}</h1>
	</header>

	<div class="ng-notif-scroll">
		<div role="tablist" aria-label={notificationsCopy.tabsLabel} class="ng-notif-tabs">
			<span
				class="tab-indicator ng-notif-tab-indicator"
				aria-hidden="true"
				style:width={`calc((100% - 8px) / ${notificationTabs.length})`}
				style:transform={`translate3d(${activeTabIndex * 100}%, 0, 0)`}
			></span>
			{#each notificationTabs as tab (tab.value)}
				{@const count = tabUnread(tab.value)}
				<button
					type="button"
					role="tab"
					aria-selected={activeTab === tab.value}
					class="ng-btn ng-notif-tab"
					onclick={() => selectTab(tab.value)}
				>
					<span>{tab.label}</span>
					{#if tab.value !== 'all' && count > 0}
						<span class="ng-notif-tab-count">
							{count}<span class="sr-only"> chưa đọc</span>
						</span>
					{/if}
				</button>
			{/each}
		</div>

		<div class="ng-notif-actions">
			<button
				type="button"
				disabled={!hasUnread || markAllMutation.isPending}
				class="ng-btn ng-notif-action ng-notif-action--read"
				onclick={markNotificationsRead}
			>
				<Icon name="check" size={15} strokeWidth={2.2} />
				{notificationsCopy.markAllRead}
			</button>
			<button
				type="button"
				disabled={visibleNotifications.length === 0}
				class="ng-btn ng-notif-action ng-notif-action--danger"
				onclick={clearNotifications}
			>
				<Icon name="trash" size={15} strokeWidth={1.9} />
				{notificationsCopy.clearAll}
			</button>
		</div>

		{#if mutationError}
			<div class="ng-notif-error" role="alert">
				<Icon name="alert-circle" size={18} strokeWidth={1.9} />
				<div>
					<div class="ng-notif-error-title">{notificationsCopy.updateErrorTitle}</div>
					<div class="ng-notif-error-text">{mutationError}</div>
				</div>
			</div>
		{/if}

		<div
			role="tabpanel"
			aria-label={notificationTabs.find((tab) => tab.value === activeTab)?.label ?? ''}
			class="ng-notif-panel"
		>
			{#key activeTab}
				<div
					class={cn(
						'ng-notif-list',
						hasSwitchedTabs &&
							(tabDirection === 'next' ? 'animate-tab-in-next' : 'animate-tab-in-prev'),
					)}
				>
					{#if notificationsQuery.isPending && !cleared}
						<div role="status" aria-label={notificationsCopy.loading} class="ng-notif-loading">
							<p>{notificationsCopy.loading}</p>
							<div class="ng-notif-skel"></div>
							<div class="ng-notif-skel"></div>
						</div>
					{:else if notificationsQuery.isError && !cleared}
						<div class="ng-notif-state" role="alert">
							<span class="ng-notif-state-icon">
								<Icon name="alert-circle" size={26} strokeWidth={1.8} />
							</span>
							<h2>{notificationsCopy.errorTitle}</h2>
							<p>{apiErrorMessage(notificationsQuery.error)}</p>
							<button
								type="button"
								class="ng-btn ng-notif-primary"
								onclick={() => void notificationsQuery.refetch()}
							>
								{notificationsCopy.retry}
							</button>
						</div>
					{:else}
						{#each visibleNotifications as item (item.id)}
							<button
								type="button"
								class={cn('ng-btn ng-notif-card', item.unread && 'is-unread')}
								onclick={() => openNotification(item)}
							>
								<span class="ng-notif-icon" aria-hidden="true">
									<Icon name={item.icon} size={22} strokeWidth={1.85} />
								</span>
								<span class="ng-notif-content">
									<span class="ng-notif-item-title">{item.title}</span>
									<span class="ng-notif-item-body">{item.body}</span>
									<span class="ng-notif-meta">
										<span
											class="ng-notif-category"
											style={categoryStyles[item.category]}
										>
											{notificationComponentsCopy.categories[item.category]}
										</span>
										<span class="ng-notif-time">{item.timeLabel}</span>
									</span>
								</span>
								{#if item.unread}
									<span class="ng-notif-dot" aria-hidden="true"></span>
								{/if}
							</button>
						{:else}
							<div class="ng-notif-state">
								<span class="ng-notif-state-icon">
									<Icon name="thong-bao" size={26} strokeWidth={1.8} />
								</span>
								<h2>{notificationsCopy.emptyTitle}</h2>
								<p>{notificationsCopy.emptyDescription}</p>
							</div>
						{/each}
					{/if}
				</div>
			{/key}
		</div>
	</div>
</div>
