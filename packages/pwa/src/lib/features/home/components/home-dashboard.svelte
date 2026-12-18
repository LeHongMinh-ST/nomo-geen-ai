<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import {
		BottomNav,
		BottomSheet,
		Button,
		Chip,
		EmptyState,
		ErrorState,
		HeaderLandscape,
		Icon,
		InlineBanner,
		type NavValue,
		Skeleton,
		SkeletonRow,
		Toast,
	} from '#lib/components';
	import { authState } from '#lib/features/auth';
	import { notificationsQueryOptions } from '#lib/features/notifications';
	import { apiErrorMessage } from '#lib/kernel/api';
	import { navigatePrimaryPage } from '#lib/kernel/navigation/app-navigation';
	import { offlineCacheKey, offlineCacheStatus } from '#lib/query/offline-cache.svelte';
	import OfflineDataBanner from '#lib/query/offline-data-banner.svelte';
	import { cn } from '#lib/utils/cn';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { homeCopy, homeRoutes, type NewsFilter } from '../constants';
	import {
		householdLocationLabel,
		newsCardsFromApi,
		newsDetailViewModel,
	} from '../model';
	import {
		householdQueryOptions,
		newsDetailQueryOptions,
		newsQueryOptions,
	} from '../queries';
	import HomeAiEntry from './home-ai-entry.svelte';
	import HomeCareSection from './home-care-section.svelte';
	import HomeWeatherSection from './home-weather-section.svelte';

	let newsFilter = $state<NewsFilter>('all');
	let newsDirection = $state<'next' | 'prev'>('next');
	let hasSwitchedNews = $state(false);
	let toastOpen = $state(false);
	let toastMessage = $state('');
	let selectedSlug = $state('');
	let detailOpen = $state(false);

	const householdId = $derived(authState.session?.household.householdId ?? null);
	const householdQuery = createQuery(() => householdQueryOptions(householdId));
	const notificationsQuery = createQuery(() => notificationsQueryOptions(householdId));
	const householdCacheKey = $derived(offlineCacheKey(householdId, 'household'));
	const householdCache = $derived(offlineCacheStatus(householdCacheKey));

	const provinceCode = $derived(
		householdQuery.data?.household.provinceCode ?? authState.session?.household.provinceCode ?? null,
	);
	const newsQuery = createQuery(() => newsQueryOptions(householdId, newsFilter, provinceCode));
	const detailQuery = createQuery(() => newsDetailQueryOptions(householdId, selectedSlug));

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
	const newsCards = $derived(newsQuery.data ? newsCardsFromApi(newsQuery.data) : []);
	const detailView = $derived(detailQuery.data ? newsDetailViewModel(detailQuery.data) : null);

	function notify(message: string): void {
		toastMessage = message;
		toastOpen = true;
	}

	function selectNewsFilter(next: NewsFilter): void {
		if (next === newsFilter) return;
		const fromIndex = homeCopy.newsFilters.findIndex((filter) => filter.value === newsFilter);
		const toIndex = homeCopy.newsFilters.findIndex((filter) => filter.value === next);
		newsDirection = toIndex < fromIndex ? 'prev' : 'next';
		hasSwitchedNews = true;
		newsFilter = next;
	}

	function openArticle(slug: string): void {
		selectedSlug = slug;
		detailOpen = true;
	}

	function closeArticle(): void {
		detailOpen = false;
		selectedSlug = '';
	}

	function handleNavigate(value: NavValue): void {
		if (value === 'trang-chu') {
			window.scrollTo({ top: 0 });
			return;
		}
		if (value === 'ai') {
			navigatePrimaryPage(homeRoutes.ai);
			return;
		}
		if (value === 'chuyen-gia') {
			navigatePrimaryPage(resolve(homeRoutes.expert));
			return;
		}
		if (value === 'cong-dong') {
			navigatePrimaryPage(resolve(homeRoutes.community));
			return;
		}
		navigatePrimaryPage(resolve(homeRoutes.profile));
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
				<span
					class="flex size-12 shrink-0 items-center justify-center rounded-pill border-2 border-white bg-white text-18 font-semibold text-green-700 shadow-lift-sm"
					aria-hidden="true">{avatarInitial}</span
				>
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

		<HomeCareSection {householdId} onNotify={notify} />

		<HomeAiEntry />

		<section aria-label={homeCopy.secondaryLabel} class="mt-6 px-5 pt-4 pb-2">
			<h2 class="m-0 text-13 leading-[18px] font-medium text-ink-2">
				{homeCopy.secondaryLabel}
			</h2>
			<nav aria-label="Liên kết phụ" class="mt-1 flex flex-wrap gap-x-5 gap-y-1">
				<a
					href={resolve(homeRoutes.expert)}
					class="inline-flex min-h-11 items-center text-15 font-medium text-green-700 no-underline"
				>
					{homeCopy.secondaryExpert}
				</a>
				<a
					href={resolve(homeRoutes.community)}
					class="inline-flex min-h-11 items-center text-15 font-medium text-green-700 no-underline"
				>
					{homeCopy.secondaryCommunity}
				</a>
			</nav>

			<details class="mt-2 rounded-card border border-card-border-soft bg-surface-tint px-3.5 py-2">
				<summary class="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-15 font-medium text-ink">
					{homeCopy.newsTitle}
					<Icon name="chevron-down" size={18} strokeWidth={1.75} class="text-ink-2" />
				</summary>
				<div id="tin-tuc" class="scroll-mt-4 pt-2 pb-3">
					<div class="mt-1 flex snap-x snap-proximity gap-2.5 scroll-px-5 scroll-smooth overflow-x-auto overscroll-x-contain">
						{#each homeCopy.newsFilters as filter (filter.value)}
							<Chip
								variant="filter"
								selected={newsFilter === filter.value}
								class="h-[46px] snap-start shrink-0 px-[22px]"
								onclick={() => selectNewsFilter(filter.value)}
							>
								{filter.label}
							</Chip>
						{/each}
					</div>
					<div class="mt-3">
						{#key newsFilter}
							<div
								class={cn(
									'flex flex-col gap-3',
									hasSwitchedNews &&
										(newsDirection === 'next'
											? 'animate-tab-in-next'
											: 'animate-tab-in-prev'),
								)}
							>
								{#if newsQuery.isPending}
									<div role="status" aria-label={homeCopy.newsLoading} class="flex flex-col gap-3">
										<SkeletonRow />
										<SkeletonRow />
									</div>
								{:else if newsQuery.isError}
									<ErrorState
										title={homeCopy.newsErrorTitle}
										description={apiErrorMessage(newsQuery.error)}
										actionLabel={homeCopy.retryLabel}
										onAction={() => void newsQuery.refetch()}
									/>
								{:else if newsCards.length === 0}
									<EmptyState
										title={homeCopy.newsEmptyTitle}
										description={homeCopy.newsEmptyDescription}
									/>
								{:else}
									{#each newsCards as article (article.id)}
										<button
											type="button"
											class="flex w-full gap-3.5 rounded-card border-[1.5px] border-card-border bg-white p-2.5 text-left text-ink"
											onclick={() => openArticle(article.slug)}
										>
											<span
												class={cn(
													'flex size-20 shrink-0 items-center justify-center rounded-thumb px-1 text-center text-11 leading-[14px] text-ink-2',
													article.imageClass,
												)}>{article.imageLabel}</span
											>
											<span class="flex min-w-0 flex-1 flex-col gap-1 pt-0.5">
												<span class="text-15 leading-[21px] font-semibold text-ink">
													{article.title}
												</span>
												<span class="text-13 leading-[18px] text-ink-2">{article.summary}</span>
												<span class="mt-auto text-12 text-ink-disabled">
													{article.categoryLabel} · {article.timeLabel}
												</span>
											</span>
										</button>
									{/each}
								{/if}
							</div>
						{/key}
					</div>
				</div>
			</details>
		</section>
	</main>

	<BottomNav fixed active="trang-chu" onNavigate={handleNavigate} />
	<BottomSheet
		bind:open={detailOpen}
		title={detailView?.title ?? homeCopy.newsDetailTitle}
		description={detailView?.summary}
		class="max-h-[82dvh] overflow-y-auto"
	>
		{#if detailQuery.isPending && selectedSlug}
			<div role="status" aria-label={homeCopy.newsDetailLoading} class="flex flex-col gap-2 pb-4">
				<p class="m-0 text-14 text-ink-2">{homeCopy.newsDetailLoading}</p>
				<Skeleton class="h-4 w-full" />
				<Skeleton class="h-4 w-5/6" />
			</div>
		{:else if detailQuery.isError && selectedSlug}
			<ErrorState
				title={homeCopy.newsDetailErrorTitle}
				description={apiErrorMessage(detailQuery.error)}
				actionLabel={homeCopy.retryLabel}
				onAction={() => void detailQuery.refetch()}
			/>
		{:else if detailView}
			<div class="flex flex-col gap-3 pb-4">
				<span class="text-13 text-ink-2">
					{detailView.categoryLabel}
					{#if detailView.timeLabel}
						· {detailView.timeLabel}
					{/if}
					{#if detailView.author}
						· {detailView.author}
					{/if}
				</span>
				{#if detailView.paragraphs.length > 0}
					{#each detailView.paragraphs as paragraph, index}
						<p class="m-0 text-15 leading-[22px] text-ink" data-paragraph={index}>{paragraph}</p>
					{/each}
				{:else}
					<p class="m-0 text-15 text-ink-2">{homeCopy.newsDetailEmpty}</p>
				{/if}
				{#if detailView.sources.length > 0}
					<div class="rounded-card bg-surface-tint p-3">
						<p class="m-0 text-13 font-semibold text-ink-2">{homeCopy.newsDetailSourceLabel}</p>
						<ul class="m-0 mt-1 list-disc pl-4 text-13 text-ink-2">
							{#each detailView.sources as source}
								<li>{source}</li>
							{/each}
						</ul>
					</div>
				{/if}
				<Button variant="tonal-green" size="m" class="self-end" onclick={closeArticle}>
					{homeCopy.newsDetailClose}
				</Button>
			</div>
		{/if}
	</BottomSheet>
	<Toast
		bind:open={toastOpen}
		message={toastMessage}
		class="bottom-[calc(136px+env(safe-area-inset-bottom,0px))]"
	/>
</div>
