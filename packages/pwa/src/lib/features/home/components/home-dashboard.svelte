<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { type Component, onMount } from 'svelte';
	import {
		BottomNav,
		HeaderLandscape,
		Icon,
		InlineBanner,
		SectionHeader,
		Skeleton,
		Toast,
	} from '#lib/components';
	import { authState } from '#lib/features/auth';
	import { notificationsQueryOptions } from '#lib/features/notifications';
	import { apiErrorMessage } from '#lib/kernel/api';
	import { offlineCacheKey, offlineCacheStatus } from '#lib/query/offline-cache.svelte';
	import OfflineDataBanner from '#lib/query/offline-data-banner.svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { homeCopy, homeRoutes } from '../constants';
	import { homeFieldFromUrl, householdLocationLabel } from '../model';
	import { householdQueryOptions } from '../queries';
	import HomeAiEntry from './home-ai-entry.svelte';
	import HomeWeatherSection from './home-weather-section.svelte';

	let toastOpen = $state(false);
	let toastMessage = $state('');
	let CareSection = $state<
		Component<{
			householdId: string | null;
			taskId: string;
			onNotify: (message: string) => void;
		}> | null
	>(null);

	onMount(() => {
		let cancelled = false;
		// Keep the care sheet/dialog chunk out of the /home first-load budget.
		void import('./home-care-section.svelte').then((module) => {
			if (!cancelled) CareSection = module.default;
		});
		return () => {
			cancelled = true;
		};
	});

	const householdId = $derived(authState.session?.household.householdId ?? null);
	const householdQuery = createQuery(() => householdQueryOptions(householdId));
	const notificationsQuery = createQuery(() => notificationsQueryOptions(householdId));
	const householdCacheKey = $derived(offlineCacheKey(householdId, 'household'));
	const householdCache = $derived(offlineCacheStatus(householdCacheKey));

	const userName = $derived(
		householdQuery.data?.household.displayName ?? authState.session?.household.displayName ?? '',
	);
	const showProfileSkeleton = $derived(householdQuery.isPending && !userName);
	const avatarInitial = $derived(userName.trim().charAt(0).toUpperCase() || '');
	const locationLabel = $derived(
		householdQuery.data
			? householdLocationLabel(householdQuery.data.household)
			: householdLocationLabel(authState.session?.household),
	);
	const unreadCount = $derived(notificationsQuery.data?.unreadCount ?? 0);
	const notificationsLabel = $derived(
		unreadCount > 0
			? homeCopy.notificationsLabelUnread.replace('{count}', String(unreadCount))
			: homeCopy.notificationsLabel,
	);
	const linkedTaskId = $derived(page.url.searchParams.get('taskId')?.trim() ?? '');
	const initialField = $derived(homeFieldFromUrl(page.url));

	function notify(message: string): void {
		toastMessage = message;
		toastOpen = true;
	}
</script>

<svelte:head>
	<title>{homeCopy.title}</title>
	<meta name="description" content={homeCopy.metaDescription} />
</svelte:head>

<div class="app-frame flex min-h-dvh flex-col bg-white">
	<main class="flex-1 pb-[calc(124px+env(safe-area-inset-bottom,0px))]">
		<header class="relative h-[132px]">
			<HeaderLandscape class="absolute top-0 left-0 h-[200px] w-full" />

			<div class="safe-top-row absolute right-4 left-4 flex items-center gap-2.5">
				<a
					href={resolve(homeRoutes.profile)}
					class="flex size-12 shrink-0 items-center justify-center rounded-pill border-2 border-white bg-white text-18 font-semibold text-green-700 shadow-lift-sm"
				>
					<span aria-hidden="true">{avatarInitial}</span>
					<span class="sr-only">{homeCopy.profileLinkLabel}</span>
				</a>
				<div class="flex min-w-0 flex-1 flex-col">
					<h1 class="m-0 flex min-w-0 flex-col text-ink">
						<span class="text-14 leading-5 font-normal text-ink-3">{homeCopy.greeting}</span>
						{#if showProfileSkeleton}
							<Skeleton class="mt-1 h-5 w-32" />
						{:else}
							<span class="truncate text-20 leading-[26px] font-semibold">{userName}</span>
						{/if}
					</h1>
					<span class="flex items-center gap-1 text-13 leading-[18px] text-ink-3">
						<Icon name="vi-tri" size={14} strokeWidth={1.75} />
						{locationLabel}
					</span>
				</div>
				<button
					type="button"
					aria-label={notificationsLabel}
					class="relative flex size-11 shrink-0 items-center justify-center rounded-pill bg-white text-ink shadow-lift-sm active:scale-95"
					onclick={() => void goto(resolve(homeRoutes.notifications))}
				>
					<Icon name="thong-bao" size={22} strokeWidth={1.75} />
					{#if unreadCount > 0}
						<span
							class="absolute top-0.5 right-0 flex h-[18px] min-w-[18px] items-center justify-center rounded-pill border-2 border-white bg-red-500 px-[5px] text-11 leading-none font-semibold text-white"
							aria-hidden="true">{unreadCount > 99 ? '99+' : unreadCount}</span
						>
					{/if}
				</button>
			</div>
		</header>

		{#if householdCache?.fromCache}
			<div class="px-5 pt-3">
				<OfflineDataBanner
					label={homeCopy.offlineCacheLabels.household}
					updatedAt={householdCache.updatedAt}
				/>
			</div>
		{/if}

		{#if householdQuery.isError || notificationsQuery.isError}
			<div class="flex flex-col gap-2 px-5 pt-3">
				{#if householdQuery.isError}
					<InlineBanner
						tone="danger"
						title={homeCopy.profileErrorTitle}
						description={apiErrorMessage(householdQuery.error)}
						actionLabel={homeCopy.retryLabel}
						onAction={() => void householdQuery.refetch()}
					/>
				{/if}
				{#if notificationsQuery.isError}
					<InlineBanner
						tone="danger"
						title={homeCopy.notificationsErrorTitle}
						description={apiErrorMessage(notificationsQuery.error)}
						actionLabel={homeCopy.retryLabel}
						onAction={() => void notificationsQuery.refetch()}
					/>
				{/if}
			</div>
		{/if}

		<HomeWeatherSection {householdId} />

		{#if CareSection}
			<CareSection {householdId} taskId={linkedTaskId} onNotify={notify} />
		{:else}
			<section aria-label={homeCopy.careTitle} class="flex flex-col gap-3 px-5 pt-[22px]">
				<SectionHeader title={homeCopy.careTitle} />
				<div
					role="status"
					aria-label={homeCopy.careLoading}
					class="flex flex-col gap-2.5 rounded-card border-[1.5px] border-card-border bg-white p-4"
				>
					<Skeleton class="h-12 w-full" />
					<Skeleton class="h-12 w-full" />
					<p class="m-0 type-caption text-ink-2">{homeCopy.careLoading}</p>
				</div>
			</section>
		{/if}

		<HomeAiEntry initialField={initialField} />
	</main>

	<BottomNav fixed active="trang-chu" />
	<Toast
		bind:open={toastOpen}
		message={toastMessage}
		class="bottom-[calc(136px+env(safe-area-inset-bottom,0px))]"
	/>
</div>
