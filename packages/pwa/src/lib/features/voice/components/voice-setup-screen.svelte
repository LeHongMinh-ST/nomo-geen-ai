<script lang="ts">
	import { Button, Icon, TextField } from '#lib/components';
	import { goBack } from '#lib/kernel/navigation/app-navigation';
	import { cn } from '#lib/utils/cn';
	import { goto } from '$app/navigation';
	import { asset, resolve } from '$app/paths';
	import { setupCopy, setupSteps, voiceRoutes } from '../constants';
	import { applySetupAnswer } from '../mock-ai';
	import { getSetupProfile, saveSetupProfile } from '../setup-profile';
	import type { SetupChatItem, SetupProfile } from '../types';
	import VoiceWaveform from './voice-waveform.svelte';

	const totalSteps = setupSteps.length;

	let stepIndex = $state(0);
	let profile = $state<SetupProfile>(getSetupProfile());
	let listening = $state(false);
	let textOpen = $state(false);
	let typed = $state('');
	let scrollEl = $state<HTMLElement | null>(null);
	let messageSeq = $state(1);

	const currentStep = $derived(setupSteps[stepIndex] ?? setupSteps[totalSteps - 1]);
	const canSubmitTyped = $derived(typed.trim().length > 0);

	let chat = $state<SetupChatItem[]>([
		{ id: 'q-0', role: 'assistant', text: setupSteps[0].question },
	]);

	$effect(() => {
		if (chat.length > 0 && scrollEl) {
			scrollEl.scrollTop = scrollEl.scrollHeight;
		}
	});

	function submitAnswer(raw: string): void {
		const text = raw.trim();
		if (!text) return;
		const step = setupSteps[stepIndex];
		if (!step) return;

		const result = applySetupAnswer(profile, step.id, text);
		profile = result.profile;
		listening = false;
		textOpen = false;
		typed = '';

		if (stepIndex + 1 >= totalSteps) {
			saveSetupProfile(profile);
			void goto(resolve(voiceRoutes.setupDone));
			return;
		}

		const nextIndex = stepIndex + 1;
		const nextStep = setupSteps[nextIndex];
		const nextQuestion =
			nextStep.id === 'care' && profile.animals.length === 0 && profile.ponds.length === 0
				? setupCopy.careQuestionFallback
				: nextStep.question;

		chat = [
			...chat,
			{ id: `m-${messageSeq++}`, role: 'user', text },
			{
				id: `m-${messageSeq++}`,
				role: 'recorded',
				text: setupCopy.recorded,
				recorded: result.recorded,
			},
			{ id: `m-${messageSeq++}`, role: 'assistant', text: nextQuestion },
		];
		stepIndex = nextIndex;
	}

	function toggleListening(): void {
		if (listening) {
			submitAnswer(currentStep.sample);
			return;
		}
		textOpen = false;
		listening = true;
	}

	function submitTyped(event: SubmitEvent): void {
		event.preventDefault();
		if (!canSubmitTyped) return;
		submitAnswer(typed);
	}
</script>

<svelte:head>
	<title>{setupCopy.title} — NomoGreen AI</title>
	<meta name="description" content={setupCopy.metaDescription} />
</svelte:head>

<div class="app-frame relative min-h-dvh overflow-hidden bg-white">
	<header
		class="absolute inset-x-0 top-0 z-10 px-5 pt-[max(50px,calc(env(safe-area-inset-top,0px)+12px))]"
	>
		<h1 class="sr-only">{setupCopy.title}</h1>
		<div class="flex items-center justify-between gap-3">
			<img
				src={asset('logo-nomogreen-wordmark.webp')}
				alt={setupCopy.logoAlt}
				width="133"
				height="24"
				class="block h-6 w-[133px]"
			/>
			<button
				type="button"
				class="inline-flex min-h-11 items-center bg-transparent text-15 text-ink-2"
				onclick={() => goBack(resolve(voiceRoutes.home))}
			>
				{setupCopy.skip}
			</button>
		</div>
		<div class="mt-2.5 flex gap-1.5" aria-hidden="true">
			{#each setupSteps as step, index (step.id)}
				<span
					class={cn(
						'h-1.5 flex-1 rounded-pill',
						index <= stepIndex ? 'bg-green-action' : 'bg-[#DDE8E0]'
					)}
				></span>
			{/each}
		</div>
		<p class="m-0 mt-2 text-14 leading-5 text-ink-2">
			{setupCopy.progress(stepIndex + 1, totalSteps)}
		</p>
	</header>

	<main
		bind:this={scrollEl}
		class="no-scrollbar absolute inset-x-0 top-[150px] bottom-[210px] flex flex-col gap-3.5 overflow-y-auto px-5 pt-3 pb-2"
	>
		{#each chat as item (item.id)}
			{#if item.role === 'assistant'}
				<div class="flex items-start gap-2.5">
					<span
						class="flex size-9 shrink-0 items-center justify-center rounded-pill bg-white text-green-700 shadow-inset-ring"
					>
						<Icon name="sparkle" size={18} strokeWidth={1.9} />
					</span>
					<div
						class="max-w-[290px] rounded-[6px_20px_20px_20px] bg-surface-board px-4 py-3 text-left text-17 leading-[25px] text-ink"
					>
						{item.text}
					</div>
				</div>
			{:else if item.role === 'user'}
				<div
					class="max-w-[300px] self-end rounded-[20px_20px_6px_20px] bg-green-600 px-4 py-3 text-left text-17 leading-[25px] text-white"
				>
					{item.text}
				</div>
			{:else if item.recorded}
				<div class="flex flex-col gap-2 rounded-[18px] border-[1.5px] border-card-border px-3.5 py-3">
					<span class="flex items-center gap-1.5 text-14 leading-5 font-medium text-green-700">
						<Icon name="check" size={16} strokeWidth={2.6} />
						{item.text}
					</span>
					<div class="flex flex-wrap gap-1.5">
						{#each item.recorded as chip, index (chip.label + index)}
							<span
								class="inline-flex h-9 max-w-full items-center gap-2 rounded-pill border border-icon-ring bg-white pr-3 pl-1.5 text-14 text-ink"
							>
								<span
									class="flex size-[26px] shrink-0 items-center justify-center rounded-pill bg-mint-50 text-green-700"
								>
									<Icon name={chip.icon} size={15} strokeWidth={1.75} />
								</span>
								<span class="truncate">{chip.label}</span>
							</span>
						{/each}
					</div>
				</div>
			{/if}
		{/each}
	</main>

	<footer
		class="absolute inset-x-0 bottom-0 flex min-h-[210px] flex-col items-center justify-center gap-3 border-t border-line-soft bg-white px-5 pt-3 pb-[max(18px,env(safe-area-inset-bottom,0px))]"
	>
		{#if textOpen}
			<form class="flex w-full flex-col gap-2.5" onsubmit={submitTyped} novalidate>
				<TextField
					bind:value={typed}
					label={setupCopy.typeLabel}
					placeholder={setupCopy.typePlaceholder}
					inputClass="text-17 font-medium"
					enterkeyhint="send"
				/>
				<div class="flex gap-2">
					<Button type="submit" variant="primary" size="l" full disabled={!canSubmitTyped}>
						{setupCopy.send}
					</Button>
					<Button
						variant="tonal-green"
						size="l"
						class="px-4"
						onclick={() => (textOpen = false)}
					>
						{setupCopy.closeType}
					</Button>
				</div>
			</form>
		{:else if listening}
			<button
				type="button"
				aria-label={setupCopy.stopLabel}
				class="flex size-[88px] items-center justify-center rounded-pill bg-green-600 shadow-cta transition-transform active:scale-[0.98]"
				onclick={toggleListening}
			>
				<span class="block size-7 rounded-[7px] bg-white"></span>
			</button>
			<VoiceWaveform animated compact class="h-8" />
			<span class="text-16 text-ink-3">{setupCopy.micListening}</span>
		{:else}
			<button
				type="button"
				aria-label={setupCopy.micLabel}
				class="flex size-[88px] items-center justify-center rounded-pill bg-green-600 text-white shadow-cta transition-transform active:scale-[0.98]"
				onclick={toggleListening}
			>
				<Icon name="giong-noi" size={37} strokeWidth={2} />
			</button>
			<span class="text-16 text-ink-3">{setupCopy.micHint}</span>
			<button
				type="button"
				class="inline-flex min-h-11 items-center gap-1.5 bg-transparent text-14 text-ink-2"
				onclick={() => {
					typed = '';
					textOpen = true;
				}}
			>
				<Icon name="ban-phim" size={18} strokeWidth={1.85} />
				{setupCopy.typeInstead}
			</button>
		{/if}
	</footer>
</div>
