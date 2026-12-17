<script lang="ts">
	import {
		BottomNav,
		BottomSheet,
		Button,
		Chip,
		EmptyState,
		Icon,
		type NavValue,
		SegmentedTabs,
		TextAreaField,
		Toast,
	} from '#lib/components';
	import { AssistantSheet } from '#lib/features/assistant';
	import { navigatePrimaryPage } from '#lib/kernel/navigation/app-navigation';
	import { cn } from '#lib/utils/cn';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		communityCategories,
		communityCopy,
		communityFilters,
		communityNews,
		communityPosts,
		communityRoutes,
		communityTabs,
	} from '../constants';
	import {
		type CommunityCategory,
		type CommunityFilter,
		type CommunityPost,
		type CommunityTab,
		filterCommunityPosts,
	} from '../model';

	let activeTab = $state<CommunityTab>('dien-dan');
	let tabDirection = $state<'next' | 'prev'>('next');
	let hasSwitchedTabs = $state(false);
	let activeFilter = $state<CommunityFilter>('all');
	let posts = $state<CommunityPost[]>(
		communityPosts.map((post) => ({ ...post, tags: [...post.tags] }))
	);
	let assistantOpen = $state(false);
	let composerOpen = $state(false);
	let draftContent = $state('');
	let toastOpen = $state(false);
	let toastMessage = $state('');

	const filteredPosts = $derived(filterCommunityPosts(posts, activeFilter));

	function selectTab(value: string): void {
		const next: CommunityTab = value === 'tin-tuc' ? 'tin-tuc' : 'dien-dan';
		if (next === activeTab) return;
		const fromIndex = communityTabs.findIndex((tab) => tab.value === activeTab);
		const toIndex = communityTabs.findIndex((tab) => tab.value === next);
		tabDirection = toIndex < fromIndex ? 'prev' : 'next';
		hasSwitchedTabs = true;
		activeTab = next;
	}

	function notify(message: string): void {
		toastMessage = message;
		toastOpen = true;
	}

	function voiceHref(text = ''): string {
		const base = resolve(communityRoutes.voice);
		return text ? `${base}?q=${encodeURIComponent(text)}` : base;
	}

	function closeComposer(): void {
		composerOpen = false;
	}

	function submitPost(event: SubmitEvent): void {
		event.preventDefault();
		const content = draftContent.trim();
		if (!content) {
			notify(communityCopy.toasts.emptyPost);
			return;
		}
		const category: CommunityCategory =
			activeFilter === 'all' ? 'rau-mau' : activeFilter;
		posts = [
			{
				id: `post-${Date.now()}`,
				author: communityCopy.authorYou,
				initial: communityCopy.authorInitial,
				meta: communityCopy.authorMeta,
				content,
				category,
				tags: [communityCategories[category], communityCopy.authorTag],
			},
			...posts,
		];
		draftContent = '';
		composerOpen = false;
		activeFilter = 'all';
		notify(communityCopy.toasts.posted);
	}

	function handleNavigate(value: NavValue): void {
		if (value === 'trang-chu') {
			navigatePrimaryPage(resolve(communityRoutes.home));
			return;
		}
		if (value === 'chuyen-gia') {
			navigatePrimaryPage(resolve(communityRoutes.expert));
			return;
		}
		if (value === 'ai') {
			assistantOpen = true;
			return;
		}
		if (value === 'cong-dong') {
			window.scrollTo({ top: 0 });
			return;
		}
		navigatePrimaryPage(resolve(communityRoutes.profile));
	}
</script>

<svelte:head>
	<title>{communityCopy.metaTitle}</title>
	<meta name="description" content={communityCopy.metaDescription} />
</svelte:head>

<div class="app-frame flex min-h-dvh flex-col bg-white">
	<header
		class="safe-top-header sticky top-0 z-30 bg-gradient-panel px-5 pb-5 shadow-lift-1"
	>
		<h1 class="m-0 text-28 leading-8 font-semibold text-ink">{communityCopy.headerTitle}</h1>
	</header>

	<main class="flex-1 pb-[calc(124px+env(safe-area-inset-bottom,0px))]">
		<div class="px-4 pt-4">
			<SegmentedTabs
				items={communityTabs}
				value={activeTab}
				ariaLabel={communityCopy.tabsLabel}
				onchange={selectTab}
			/>
		</div>

		{#key activeTab}
			<div
				role="tabpanel"
				aria-label={communityTabs.find((tab) => tab.value === activeTab)?.label ?? ''}
				class={cn(
					hasSwitchedTabs &&
						(tabDirection === 'next' ? 'animate-tab-in-next' : 'animate-tab-in-prev')
				)}
			>
		{#if activeTab === 'dien-dan'}
			<div
				class="mx-4 mt-4 flex items-center gap-2 rounded-[22px] border border-card-border-soft bg-white p-2 pl-3 shadow-lift-1"
			>
				<button
					type="button"
					aria-label={communityCopy.composerLabel}
					class="flex min-w-0 flex-1 items-center gap-2.5 bg-transparent py-1.5 text-left"
					onclick={() => (composerOpen = true)}
				>
					<span
						class="flex size-10 shrink-0 items-center justify-center rounded-pill bg-mint-50 text-15 font-semibold text-green-700"
						aria-hidden="true">{communityCopy.authorInitial}</span
					>
					<span class="min-w-0 flex-1 truncate text-16 leading-6 text-ink-3">
						{communityCopy.composerPlaceholder}
					</span>
				</button>
				<button
					type="button"
					aria-label={communityCopy.cameraLabel}
					class="flex size-11 shrink-0 items-center justify-center rounded-pill border border-mint-200 bg-white text-green-700 shadow-inset-ring transition-transform active:scale-95"
					onclick={() => notify(communityCopy.toasts.photoPending)}
				>
					<Icon name="camera" size={21} strokeWidth={1.85} />
				</button>
			</div>

			<section
				class="mt-3 flex snap-x snap-proximity gap-2 scroll-px-4 scroll-smooth overflow-x-auto overscroll-x-contain px-4"
				aria-label={communityCopy.filtersLabel}
			>
				{#each communityFilters as filter (filter.value)}
					<Chip
						variant="filter"
						selected={activeFilter === filter.value}
						class="snap-start"
						onclick={() => (activeFilter = filter.value)}
					>
						{filter.label}
					</Chip>
				{/each}
			</section>

			<div class="mt-3 flex flex-col gap-3 px-4">
				{#each filteredPosts as post (post.id)}
					<article
						class="rounded-[22px] border border-card-border-soft bg-white p-4 shadow-lift-1"
					>
						<header class="flex items-center gap-2.5">
							<span
								class="flex size-10 shrink-0 items-center justify-center rounded-pill bg-mint-50 text-14 font-semibold text-green-700"
								aria-hidden="true">{post.initial}</span
							>
							<div class="min-w-0 flex-1">
								<h3 class="m-0 text-16 leading-[22px] font-semibold text-ink">
									{post.author}
								</h3>
								<p class="m-0 mt-0.5 text-13 leading-[18px] text-ink-2">{post.meta}</p>
							</div>
						</header>

						<p class="m-0 mt-3 text-16 leading-[25px] text-ink">{post.content}</p>

						{#if post.imageLabel}
							<div
								role="img"
								aria-label={post.imageLabel}
								class="mt-3 flex min-h-[168px] items-start rounded-[16px] bg-[#e4f2e7] p-2 text-13 leading-[18px] text-ink-2"
							>
								<span>{post.imageLabel}</span>
							</div>
						{/if}

						{#if post.tags.length > 0}
							<div class="mt-3 flex flex-wrap gap-2">
								{#each post.tags as tag (tag)}
									<span
										class="rounded-pill bg-mint-50 px-2.5 py-1 text-13 leading-[18px] text-green-700"
									>
										{tag}
									</span>
								{/each}
							</div>
						{/if}

						{#if post.expertAnswer}
							<p
								class="m-0 mt-3 rounded-block bg-surface-fill px-3.5 py-3 text-15 leading-[22px] text-ink-2"
							>
								<strong class="font-semibold text-green-700">
									{communityCopy.expertReplyPrefix}
								</strong>
								{post.expertAnswer}
							</p>
						{/if}
					</article>
				{:else}
					<EmptyState
						title={communityCopy.emptyFeedTitle}
						description={communityCopy.emptyFeedDescription}
					/>
				{/each}
			</div>
		{:else}
			<div class="mt-4 flex flex-col gap-3 px-4">
				{#each communityNews as article (article.id)}
					<button
						type="button"
						class="flex w-full gap-3.5 rounded-card border-[1.5px] border-card-border bg-white p-3 text-left text-ink"
						onclick={() => notify(communityCopy.toasts.newsPending)}
					>
						<span
							class={cn(
								'flex size-24 shrink-0 items-center justify-center rounded-thumb px-1 text-center text-11 leading-[14px] text-ink-2',
								article.imageClass
							)}>{article.imageLabel}</span
						>
						<span class="flex min-w-0 flex-1 flex-col gap-1 pt-0.5">
							<span class="text-15 leading-[21px] font-semibold text-ink">
								{article.title}
							</span>
							<span class="text-13 leading-[18px] text-ink-2">{article.description}</span>
							<span class="mt-auto text-12 text-ink-disabled">
								{article.categoryLabel} · {article.timeLabel}
							</span>
						</span>
					</button>
				{/each}
			</div>
		{/if}
			</div>
		{/key}
	</main>

	<BottomNav fixed active="cong-dong" onNavigate={handleNavigate} />

	<BottomSheet
		bind:open={composerOpen}
		title={communityCopy.composerSheetTitle}
		description={communityCopy.composerSheetDescription}
	>
		<form class="mt-2 flex flex-col gap-3" onsubmit={submitPost} novalidate>
			<TextAreaField
				bind:value={draftContent}
				label={communityCopy.postContentLabel}
				placeholder={communityCopy.postContentPlaceholder}
				textareaClass="min-h-[120px] rounded-[18px] bg-surface-tint"
			/>
			<div class="flex gap-2">
				<Button variant="tonal-green" size="m" full onclick={closeComposer}>
					{communityCopy.cancelLabel}
				</Button>
				<Button type="submit" variant="primary" size="m" full>
					{communityCopy.submitLabel}
				</Button>
			</div>
		</form>
	</BottomSheet>

	<AssistantSheet
		bind:open={assistantOpen}
		onAsk={() => void goto(voiceHref())}
		onDiagnose={() => notify(communityCopy.toasts.cameraPending)}
		onRecent={(question) => void goto(voiceHref(question))}
		onHistory={() => notify(communityCopy.toasts.historyEmpty)}
	/>
	<Toast
		bind:open={toastOpen}
		message={toastMessage}
		class="bottom-[calc(136px+env(safe-area-inset-bottom,0px))]"
	/>
</div>
