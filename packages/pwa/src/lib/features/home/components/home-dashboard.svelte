<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import {
		BottomNav,
		BottomSheet,
		Button,
		ButtonLink,
		Chip,
		EmptyState,
		ErrorState,
		HeaderLandscape,
		Icon,
		InlineBanner,
		type NavValue,
		PotPlant,
		SectionHeader,
		Skeleton,
		SkeletonRow,
		Toast,
	} from '#lib/components';
	import { AssistantSheet } from '#lib/features/assistant';
	import { authState } from '#lib/features/auth';
	import { notificationsQueryOptions } from '#lib/features/notifications';
	import { apiErrorMessage } from '#lib/kernel/api';
	import { navigatePrimaryPage } from '#lib/kernel/navigation/app-navigation';
	import { cn } from '#lib/utils/cn';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { homeCopy, homeRoutes, type NewsFilter } from '../constants';
	import {
		householdLocationLabel,
		newsCardsFromApi,
		newsDetailViewModel,
		weatherViewModel,
	} from '../model';
	import {
		householdQueryOptions,
		newsDetailQueryOptions,
		newsQueryOptions,
		weatherQueryOptions,
	} from '../queries';

	let newsFilter = $state<NewsFilter>('all');
	let newsDirection = $state<'next' | 'prev'>('next');
	let hasSwitchedNews = $state(false);
	let assistantOpen = $state(false);
	let toastOpen = $state(false);
	let toastMessage = $state('');
	let selectedSlug = $state('');
	let detailOpen = $state(false);

	const householdId = $derived(authState.session?.household.householdId ?? null);
	const householdQuery = createQuery(() => householdQueryOptions(householdId));
	const weatherQuery = createQuery(() => weatherQueryOptions(householdId));
	const notificationsQuery = createQuery(() => notificationsQueryOptions(householdId));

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
	const weatherView = $derived(weatherQuery.data ? weatherViewModel(weatherQuery.data) : null);
	const newsCards = $derived(newsQuery.data ? newsCardsFromApi(newsQuery.data) : []);
	const detailView = $derived(detailQuery.data ? newsDetailViewModel(detailQuery.data) : null);

	function voiceHref(question: string = homeCopy.voicePrompt): string {
		const base = resolve(homeRoutes.voice);
		return question ? `${base}?q=${encodeURIComponent(question)}` : base;
	}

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
		if (value === 'chuyen-gia') {
			navigatePrimaryPage(resolve(homeRoutes.expert));
			return;
		}
		if (value === 'ai') {
			assistantOpen = true;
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
		<header class="relative h-[236px]">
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

			<div
				class="absolute top-[152px] right-5 left-5 flex h-[76px] items-center gap-2 rounded-[24px] border-[1.5px] border-mint-300 bg-white py-2.5 pr-3 pl-4 shadow-lift-1"
			>
				<button
					type="button"
					class="flex min-w-0 flex-1 items-center gap-3 bg-transparent pr-1 text-left"
					aria-label={`Mở ${homeCopy.askCardTitle}`}
					onclick={() => (assistantOpen = true)}
				>
					<Icon name="sparkle" size={26} strokeWidth={1.75} class="shrink-0 text-green-700" />
					<span class="flex min-w-0 flex-1 flex-col">
						<span class="text-17 leading-[22px] font-semibold text-ink">{homeCopy.askCardTitle}</span>
						<span class="truncate text-14 leading-5 text-ink-2">{homeCopy.askCardSubtitle}</span>
					</span>
				</button>
				<ButtonLink
					href={voiceHref()}
					variant="primary"
					size="m"
					class="gap-1.5 px-4"
				>
					<Icon name="mic" size={20} strokeWidth={1.9} />
					{homeCopy.voiceCta}
				</ButtonLink>
			</div>
		</header>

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

		<section
			class="mt-[18px] rounded-[28px] bg-[linear-gradient(180deg,#C9EEFA_0%,#DDF4EC_55%,#E4F5E8_100%)] px-5 pb-4"
		>
			<div>
				<div class="relative h-[76px]">
					<h2 class="absolute top-[22px] left-[12px] m-0 text-22 leading-[30px] font-semibold text-ink">
						{homeCopy.weatherTitle}
					</h2>
					<svg
						width="96"
						height="76"
						viewBox="0 0 104 84"
						class="absolute right-[12px] bottom-0"
						aria-hidden="true"
						focusable="false"
					>
						<path d="M58 84 C58 60 54 44 44 30" fill="none" stroke="#3F8F3A" stroke-linecap="round" stroke-width="3" />
						<path d="M62 84 C64 62 72 48 86 40" fill="none" stroke="#3F8F3A" stroke-linecap="round" stroke-width="3" />
						<path d="M44 30 C30 30 22 22 22 10 C34 10 42 18 44 30Z" fill="#8CC441" />
						<path d="M50 52 C38 56 28 52 22 42 C34 38 44 42 50 52Z" fill="#5FAF4E" />
						<path d="M86 40 C88 28 96 22 104 22 C102 34 96 40 86 40Z" fill="#8CC441" />
						<path d="M68 60 C74 50 84 46 96 48 C90 58 80 62 68 60Z" fill="#5FAF4E" />
					</svg>
				</div>

				{#if weatherQuery.isPending}
					<div
						role="status"
						aria-label={homeCopy.weatherLoading}
						class="rounded-[24px] bg-white px-4 pt-3.5 pb-4"
					>
						<p class="m-0 text-14 text-ink-2">{homeCopy.weatherLoading}</p>
						<Skeleton class="mt-3 h-14 w-32" />
						<Skeleton class="mt-3 h-4 w-3/4" />
						<div class="mt-4 grid grid-cols-3 gap-2">
							<Skeleton class="h-12 w-full" />
							<Skeleton class="h-12 w-full" />
							<Skeleton class="h-12 w-full" />
						</div>
					</div>
				{:else if weatherQuery.isError}
					<ErrorState
						title={homeCopy.weatherErrorTitle}
						description={apiErrorMessage(weatherQuery.error)}
						actionLabel="Thử lại"
						onAction={() => void weatherQuery.refetch()}
					/>
				{:else if weatherView?.available}
					<a
						href={voiceHref(homeCopy.weatherQuestion)}
						class="block rounded-[24px] bg-white px-4 pt-3.5 text-ink no-underline"
					>
						<div class="flex items-center justify-between gap-3">
							<span class="text-17 leading-6 font-medium">{weatherView.locationLabel}</span>
							<span class="inline-flex min-h-10 items-center gap-0.5 text-14 text-ink-2">
								{homeCopy.weatherDetail}
								<Icon name="chevrons-right" size={18} strokeWidth={1.75} />
							</span>
						</div>
						<div
							class="flex h-24 items-center gap-3.5 overflow-hidden rounded-block bg-[linear-gradient(135deg,#EAF6FD_0%,#D8EEFA_100%)] px-3.5 py-3"
						>
							<svg width="56" height="56" viewBox="0 0 40 40" class="shrink-0" aria-hidden="true" focusable="false">
								<circle cx="20" cy="20" r="9" fill="#F5A623" />
								<g stroke="#F5A623" stroke-linecap="round" stroke-width="2.6">
									<path d="M20 3v4 M20 33v4 M3 20h4 M33 20h4 M8 8l2.8 2.8 M29.2 29.2L32 32 M8 32l2.8-2.8 M29.2 10.8L32 8" />
								</g>
							</svg>
							<span class="flex min-w-0 flex-col">
								<span class="text-[34px] leading-[38px] font-medium">{weatherView.temp}</span>
								<span class="truncate text-14 leading-5 text-ink-blue">{weatherView.summary}</span>
							</span>
						</div>
						{#if weatherView.hasForecast}
							<div class="mt-1.5 grid grid-cols-3">
								{#each weatherView.forecast as item, index (item.day)}
									<span
										class={cn(
											'flex flex-col items-center gap-0.5 px-0.5 pt-2.5 pb-3',
											index < weatherView.forecast.length - 1 && 'border-r border-line-soft',
										)}
									>
										<span class="text-14 text-ink-2">{item.day}</span>
										{#if item.kind === 'sun'}
											<svg width="30" height="30" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
												<circle cx="20" cy="20" r="9" fill="#F5A623" />
												<g stroke="#F5A623" stroke-linecap="round" stroke-width="2.6">
													<path d="M20 3v4 M20 33v4 M3 20h4 M33 20h4 M8 8l2.8 2.8 M29.2 29.2L32 32 M8 32l2.8-2.8 M29.2 10.8L32 8" />
												</g>
											</svg>
										{:else if item.kind === 'rain'}
											<svg width="30" height="30" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
												<path d="M12 26a7 7 0 0 1 1-13.9A9 9 0 0 1 30 15a5.5 5.5 0 0 1 0 11z" fill="#9CC9E8" />
												<path d="M15 30l-2 4 M21 30l-2 4 M27 30l-2 4" stroke="#0A6FC2" stroke-linecap="round" stroke-width="2.4" />
											</svg>
										{:else}
											<svg width="30" height="30" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
												<circle cx="15" cy="15" r="6" fill="#F5A623" />
												<path d="M13 30a6.5 6.5 0 0 1 1-12.9A8 8 0 0 1 29 20a5 5 0 0 1 0 10z" fill="#CFE3F1" />
											</svg>
										{/if}
										<b class="text-17 font-semibold text-ink">{item.temp}</b>
										<span class="text-13 text-ink-2">{item.note}</span>
									</span>
								{/each}
							</div>
						{:else if weatherView.metrics.length > 0}
							<div class="mt-1.5 grid grid-cols-3">
								{#each weatherView.metrics as item, index (item.label)}
									<span
										class={cn(
											'flex flex-col items-center gap-0.5 px-0.5 pt-2.5 pb-3',
											index < weatherView.metrics.length - 1 && 'border-r border-line-soft',
										)}
									>
										<b class="text-17 font-semibold text-ink">{item.value}</b>
										<span class="text-13 text-ink-2">{item.label}</span>
									</span>
								{/each}
							</div>
						{/if}
					</a>
				{:else}
					<div class="rounded-[24px] bg-white px-4 pt-3.5 pb-4 text-ink">
						<div class="flex items-center justify-between gap-3">
							<span class="text-17 leading-6 font-medium">{weatherView?.locationLabel ?? locationLabel}</span>
							<span class="inline-flex min-h-10 items-center gap-0.5 text-14 text-ink-2">
								{homeCopy.weatherDetail}
								<Icon name="chevrons-right" size={18} strokeWidth={1.75} />
							</span>
						</div>
						<InlineBanner
							tone="info"
							description={weatherView?.summary ?? homeCopy.weatherUnavailable}
							class="mt-2"
						/>
					</div>
				{/if}

				{#if weatherView?.primaryAlert}
					<div class="mt-3 flex items-center gap-3 rounded-[20px] bg-yellow-50 py-3 pr-3 pl-4">
						<span class="flex-1 text-15 leading-[21px] text-ink">
							<strong class="font-semibold text-yellow-ink">{weatherView.primaryAlert.title}.</strong>
							{' '}{weatherView.primaryAlert.message}
						</span>
						<a
							href={voiceHref(weatherView.primaryAlert.title)}
							class="flex h-[60px] shrink-0 items-center gap-1.5 rounded-block bg-white pr-3 pl-2 text-15 font-medium text-blue-600 no-underline"
						>
							<span
								class="flex size-9 shrink-0 items-center justify-center rounded-pill bg-yellow-500 text-white"
							>
								<Icon name="alert-dot" size={18} strokeWidth={2.2} />
							</span>
							<span class="w-[60px] text-center leading-[17px] whitespace-pre-line">{homeCopy.weatherAlertAction.replace(' ', '\n')}</span>
						</a>
					</div>
				{:else if weatherView}
					<div class="mt-3 flex items-center gap-3 rounded-[20px] bg-mint-50 px-4 py-3 text-15 leading-[21px] text-ink">
						<Icon name="check" size={18} strokeWidth={2} class="shrink-0 text-green-700" />
						<span>{homeCopy.weatherNoAlert}</span>
					</div>
				{/if}
			</div>

			<section
				class="mt-4 flex flex-col items-center gap-3 rounded-[24px] border border-divider bg-white px-5 pt-5 pb-6 text-center shadow-lift-1"
			>
				<div class="flex w-full items-center justify-between">
					<h2 class="m-0 text-21 leading-7 font-semibold text-ink">{homeCopy.scanTitle}</h2>
					<button
						type="button"
						class="inline-flex min-h-11 items-center gap-1 bg-transparent text-15 text-ink-2"
						onclick={() => void goto(`${resolve(homeRoutes.diagnosis)}?view=history`)}
					>
						{homeCopy.scanHistory}
						<Icon name="chevrons-right" size={18} strokeWidth={1.75} />
					</button>
				</div>
				<PotPlant size={200} class="h-auto w-[200px]" />
				<p class="m-0 text-17 leading-[25px] font-medium text-ink">{homeCopy.scanDescription}</p>
				<Button
					variant="primary"
					size="l"
					class="px-8"
					onclick={() => void goto(resolve(homeRoutes.diagnosis))}
				>
					<Icon name="camera" size={24} strokeWidth={1.75} />
					{homeCopy.scanCamera}
				</Button>
			</section>
		</section>

		<section id="hoi-dap" class="scroll-mt-4 px-5 pt-[22px] pb-1">
			<SectionHeader title={homeCopy.askTitle} actionLabel={homeCopy.askOther} actionHref={voiceHref()} />
			<p class="m-0 mb-1 text-15 text-ink-2">{homeCopy.askSubtitle}</p>
			<div>
				{#each homeCopy.suggestedQuestions as item, index (item.id)}
					<a
						href={voiceHref(item.question)}
						class={cn(
							'flex items-center gap-3 px-1 py-3.5 text-ink no-underline',
							index < homeCopy.suggestedQuestions.length - 1 && 'border-b border-line-soft',
						)}
					>
						<span
							class="flex size-9 shrink-0 items-center justify-center rounded-thumb bg-white text-green-700 shadow-inset-ring"
						>
							<Icon name="hoi-dap" size={19} strokeWidth={1.9} />
						</span>
						<span class="flex-1 text-16">{item.question}</span>
						<Icon name="chevron-right" size={18} strokeWidth={1.85} class="shrink-0 text-ink-disabled" />
					</a>
				{/each}
			</div>
		</section>

		<section id="tin-tuc" class="scroll-mt-4 pt-[18px] pb-[22px]">
			<div class="px-5">
				<SectionHeader
					title={homeCopy.newsTitle}
					actionLabel={homeCopy.newsAll}
					onAction={() => notify(homeCopy.toasts.newsAllPending)}
				/>
			</div>
			<div
				class="mt-2 flex snap-x snap-proximity gap-2.5 scroll-px-5 scroll-smooth overflow-x-auto overscroll-x-contain px-5"
			>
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
			<div class="mt-3.5 px-5">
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
								actionLabel="Thử lại"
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
											'flex size-24 shrink-0 items-center justify-center rounded-thumb px-1 text-center text-11 leading-[14px] text-ink-2',
											article.imageClass,
										)}>{article.imageLabel}</span
									>
									<span class="flex min-w-0 flex-1 flex-col gap-1 pt-0.5">
										<span class="text-15 leading-[21px] font-semibold text-ink">{article.title}</span>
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
		</section>
	</main>

	<BottomNav fixed active="trang-chu" onNavigate={handleNavigate} />
	<AssistantSheet
		bind:open={assistantOpen}
		onAsk={() => void goto(voiceHref())}
		onDiagnose={() => void goto(resolve(homeRoutes.diagnosis))}
		onRecent={(question) => void goto(voiceHref(question))}
		onHistory={() => notify(homeCopy.toasts.historyEmpty)}
	/>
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
				actionLabel="Thử lại"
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
