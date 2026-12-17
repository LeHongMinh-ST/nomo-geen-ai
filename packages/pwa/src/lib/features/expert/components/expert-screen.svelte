<script lang="ts">
	import {
		BottomNav,
		Button,
		Icon,
		type NavValue,
		SectionHeader,
		TextAreaField,
		Toast,
	} from '#lib/components';
	import { AssistantSheet } from '#lib/features/assistant';
	import { navigatePrimaryPage } from '#lib/kernel/navigation/app-navigation';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		type ExpertQuestion,
		expertCopy,
		expertList,
		expertQuestions,
		expertRoutes,
	} from '../constants';

	let assistantOpen = $state(false);
	let toastOpen = $state(false);
	let toastMessage = $state('');
	let question = $state('');
	let showAllQuestions = $state(false);
	let myQuestions = $state<ExpertQuestion[]>(expertQuestions.map((item) => ({ ...item })));

	const visibleQuestions = $derived(
		showAllQuestions ? myQuestions : myQuestions.slice(0, 1)
	);

	function notify(message: string): void {
		toastMessage = message;
		toastOpen = true;
	}

	function voiceHref(text = ''): string {
		const base = resolve(expertRoutes.voice);
		return text ? `${base}?q=${encodeURIComponent(text)}` : base;
	}

	function submitQuestion(event: SubmitEvent): void {
		event.preventDefault();
		const text = question.trim();
		if (!text) {
			notify(expertCopy.toasts.emptyQuestion);
			return;
		}
		myQuestions = [
			{
				id: `question-${Date.now()}`,
				question: text,
				answered: false,
				timeLabel: expertCopy.questionTimeNow,
			},
			...myQuestions,
		];
		question = '';
		showAllQuestions = true;
		notify(expertCopy.toasts.sent);
	}

	function handleNavigate(value: NavValue): void {
		if (value === 'trang-chu') {
			navigatePrimaryPage(resolve(expertRoutes.home));
			return;
		}
		if (value === 'chuyen-gia') {
			window.scrollTo({ top: 0 });
			return;
		}
		if (value === 'ai') {
			assistantOpen = true;
			return;
		}
		if (value === 'cong-dong') {
			navigatePrimaryPage(resolve(expertRoutes.community));
			return;
		}
		navigatePrimaryPage(resolve(expertRoutes.profile));
	}
</script>

<svelte:head>
	<title>{expertCopy.metaTitle}</title>
	<meta name="description" content={expertCopy.metaDescription} />
</svelte:head>

<div class="app-frame flex min-h-dvh flex-col bg-white">
	<header
		class="safe-top-header sticky top-0 z-30 bg-gradient-panel px-5 pb-5 shadow-lift-1"
	>
		<h1 class="m-0 text-28 leading-8 font-semibold text-ink">{expertCopy.headerTitle}</h1>
	</header>

	<main class="flex-1 pb-[calc(124px+env(safe-area-inset-bottom,0px))]">
		<form
			class="mx-4 mt-4 flex flex-col rounded-[22px] border border-card-border-soft bg-white p-4 shadow-lift-1"
			onsubmit={submitQuestion}
			novalidate
		>
			<TextAreaField
				bind:value={question}
				label={expertCopy.composerLabel}
				placeholder={expertCopy.composerPlaceholder}
				class="[&>label]:sr-only"
				textareaClass="min-h-[92px] resize-none rounded-[18px] border-transparent bg-surface-fill px-4 py-3.5 text-16 leading-6 font-normal text-ink placeholder:text-ink-placeholder"
			/>
			<div class="mt-3.5 flex flex-wrap gap-2">
				<Button
					variant="tonal-green"
					size="m"
					class="px-2.5 text-14"
					onclick={() => notify(expertCopy.toasts.photoPending)}
				>
					<Icon name="camera" size={17} strokeWidth={1.8} />
					{expertCopy.addPhotoLabel}
				</Button>
				<Button
					variant="tonal-green"
					size="m"
					class="px-2.5 text-14"
					onclick={() => void goto(voiceHref(question.trim()))}
				>
					<Icon name="mic" size={17} strokeWidth={1.8} />
					{expertCopy.voiceLabel}
				</Button>
				<Button type="submit" variant="primary" size="m" class="px-3 text-14">
					{expertCopy.sendLabel}
				</Button>
			</div>
		</form>

		<section class="mt-5">
			<div class="px-5">
				<SectionHeader
					title={expertCopy.expertsTitle}
					actionLabel={expertCopy.expertsAll}
					onAction={() => notify(expertCopy.toasts.allExperts)}
				/>
			</div>
			<div
				class="mt-3 flex snap-x snap-proximity gap-3 scroll-px-5 scroll-smooth overflow-x-auto overscroll-x-contain px-5 pb-1"
			>
				{#each expertList as expert (expert.id)}
					<a
						href={`tel:${expert.phone}`}
						aria-label={`${expertCopy.callExpertLabel} ${expert.name}`}
						class="flex w-[164px] snap-start shrink-0 flex-col items-center rounded-[22px] border border-card-border-soft bg-white px-3 pt-4 pb-3.5 text-center text-ink no-underline shadow-lift-1 transition-transform active:scale-[0.98]"
					>
						<span class="relative inline-flex">
							<span
								class="flex size-16 items-center justify-center rounded-pill bg-mint-50 text-22 font-semibold text-green-700"
								aria-hidden="true">{expert.initial}</span
							>
							{#if expert.online}
								<span
									class="absolute right-0.5 bottom-0.5 size-3.5 rounded-pill border-2 border-white bg-green-leaf"
									role="status"
									aria-label={expertCopy.expertOnlineLabel}
								></span>
							{/if}
						</span>
						<span class="mt-2 block w-full truncate text-15 leading-5 font-semibold text-ink">
							{expert.name}
						</span>
						<span class="mt-1 flex items-center justify-center gap-1 text-13 leading-[18px] text-ink-2">
							<Icon
								name={expert.icon}
								size={14}
								strokeWidth={1.85}
								class="shrink-0 text-green-700"
							/>
							{expert.role}
						</span>
					</a>
				{/each}
			</div>
		</section>

		<section class="mt-5 px-4">
			<SectionHeader
				title={expertCopy.questionsTitle}
				actionLabel={showAllQuestions ? expertCopy.questionsLess : expertCopy.questionsAll}
				onAction={() => (showAllQuestions = !showAllQuestions)}
			/>
			<div class="mt-3 flex flex-col gap-3">
				{#each visibleQuestions as item (item.id)}
					<article
						class="rounded-[22px] border border-card-border-soft bg-white p-4 shadow-lift-1"
					>
						<div class="flex items-start justify-between gap-3">
							<h3 class="m-0 flex-1 text-17 leading-[24px] font-medium text-ink">
								{item.question}
							</h3>
							{#if item.answered}
								<span
									class="inline-flex shrink-0 items-center gap-1.5 rounded-pill bg-mint-100 px-2.5 py-1 text-13 leading-[18px] font-medium text-green-700"
								>
									<span class="size-1.5 rounded-pill bg-green-action" aria-hidden="true"></span>
									{expertCopy.answeredLabel}
								</span>
							{:else}
								<span
									class="inline-flex shrink-0 items-center gap-1.5 rounded-pill bg-yellow-50 px-2.5 py-1 text-13 leading-[18px] font-medium text-yellow-ink"
								>
									<span class="size-1.5 rounded-pill bg-yellow-caution" aria-hidden="true"></span>
									{expertCopy.pendingLabel}
								</span>
							{/if}
						</div>
						<p class="m-0 mt-1 text-13 leading-[18px] text-ink-2">{item.timeLabel}</p>
						{#if item.answer}
							<p
								class="m-0 mt-3 rounded-block bg-mint-50 px-3.5 py-3 text-15 leading-[22px] text-ink-2"
							>
								<strong class="font-semibold text-green-700">{item.answerAuthor}:</strong>
								{item.answer}
							</p>
						{/if}
					</article>
				{/each}
			</div>
		</section>
	</main>

	<BottomNav fixed active="chuyen-gia" onNavigate={handleNavigate} />
	<AssistantSheet
		bind:open={assistantOpen}
		onAsk={() => void goto(voiceHref())}
		onDiagnose={() => notify(expertCopy.toasts.cameraPending)}
		onRecent={(recentQuestion) => void goto(voiceHref(recentQuestion))}
		onHistory={() => notify(expertCopy.toasts.historyEmpty)}
	/>
	<Toast
		bind:open={toastOpen}
		message={toastMessage}
		class="bottom-[calc(136px+env(safe-area-inset-bottom,0px))]"
	/>
</div>
