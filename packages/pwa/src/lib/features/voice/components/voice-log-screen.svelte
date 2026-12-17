<script lang="ts">
	import { onDestroy } from 'svelte';
	import { Button, Icon, TextField } from '#lib/components';
	import { AiAnswerCard } from '#lib/features/assistant';
	import { DraftConfirmationCard, type EntityDraft } from '#lib/features/capture';
	import { goBack } from '#lib/kernel/navigation/app-navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { voiceLogCopy, voiceRoutes } from '../constants';
	import { answerQuestion, buildVoiceLogDraft } from '../mock-ai';
	import type { AiAnswer } from '../types';
	import VoiceWaveform from './voice-waveform.svelte';

	type Phase = 'listening' | 'processing' | 'confirm' | 'answer' | 'saved';

	const initialQuery = page.url.searchParams.get('q')?.trim() ?? '';

	let phase = $state<Phase>('listening');
	let isQuestion = $state(Boolean(initialQuery));
	let transcript = $state(initialQuery || voiceLogCopy.sampleTranscript);
	let textOpen = $state(false);
	let typed = $state('');
	let draft = $state<EntityDraft | null>(null);
	let answer = $state<AiAnswer | null>(null);
	let timer: ReturnType<typeof setTimeout> | undefined;

	const canSubmitTyped = $derived(typed.trim().length > 0);

	function clearTimer(): void {
		if (timer) {
			clearTimeout(timer);
			timer = undefined;
		}
	}

	function processTranscript(text: string): void {
		const value = text.trim();
		if (!value) return;
		transcript = value;
		textOpen = false;
		phase = 'processing';
		clearTimer();
		timer = setTimeout(() => {
			if (isQuestion) {
				answer = answerQuestion(value);
				phase = 'answer';
			} else {
				draft = buildVoiceLogDraft(value);
				phase = 'confirm';
			}
		}, 550);
	}

	function stopListening(): void {
		processTranscript(transcript);
	}

	function openTyping(): void {
		typed = transcript;
		textOpen = true;
	}

	function submitTyped(event: SubmitEvent): void {
		event.preventDefault();
		if (!canSubmitTyped) return;
		processTranscript(typed);
	}

	function resetListening(kind: 'log' | 'ask'): void {
		clearTimer();
		phase = 'listening';
		isQuestion = kind === 'ask';
		transcript = kind === 'ask' ? voiceLogCopy.sampleQuestion : voiceLogCopy.sampleTranscript;
		draft = null;
		answer = null;
		textOpen = false;
		typed = '';
	}

	function editTranscript(): void {
		clearTimer();
		phase = 'listening';
		draft = null;
		typed = transcript;
		textOpen = true;
	}

	function saveDraft(): void {
		phase = 'saved';
	}

	onDestroy(clearTimer);
</script>

<svelte:head>
	<title>{voiceLogCopy.title} — NomoGreen AI</title>
	<meta name="description" content={voiceLogCopy.metaDescription} />
</svelte:head>

<div class="app-frame flex min-h-dvh flex-col bg-white">
	<header class="safe-top-header sticky top-0 z-20 flex items-center gap-2 bg-white px-4 pb-2 shadow-lift-1">
		<button
			type="button"
			aria-label={voiceLogCopy.backLabel}
			class="flex size-11 shrink-0 items-center justify-center rounded-pill bg-transparent text-ink active:bg-mint-50"
			onclick={() => goBack(resolve(voiceRoutes.home))}
		>
			<Icon name="arrow-left" size={22} strokeWidth={1.85} />
		</button>
		<h1 class="m-0 text-19 leading-7 font-semibold text-ink">{voiceLogCopy.title}</h1>
	</header>

	<main class="flex flex-1 flex-col items-center overflow-y-auto px-6 pb-6 text-center">
		{#if phase === 'listening'}
			{#if !textOpen}
				<p class="m-0 mt-10 text-18 leading-[25px] text-ink-2">{voiceLogCopy.listening}</p>
				<p class="m-0 mt-[18px] max-w-[340px] text-24 leading-[34px] font-medium text-ink">
					“{transcript}”
				</p>
				<VoiceWaveform animated class="mt-12 h-[70px]" />

				<div class="mt-auto flex flex-col items-center gap-3.5 pt-8 pb-8">
					<button
						type="button"
						aria-label={voiceLogCopy.stopLabel}
						class="flex size-24 items-center justify-center rounded-pill bg-green-600 shadow-cta transition-transform active:scale-[0.98]"
						onclick={stopListening}
					>
						<span class="block size-[30px] rounded-[8px] bg-white"></span>
					</button>
					<span class="text-16 leading-6 text-ink-3">{voiceLogCopy.stopHint}</span>
					<button
						type="button"
						class="inline-flex min-h-11 items-center gap-1.5 bg-transparent text-14 text-ink-2"
						onclick={openTyping}
					>
						<Icon name="ban-phim" size={18} strokeWidth={1.85} />
						{voiceLogCopy.typeInstead}
					</button>
				</div>
			{:else}
				<div class="mt-8 flex w-full max-w-[350px] flex-col gap-3 text-left">
					<form onsubmit={submitTyped} novalidate>
						<TextField
							bind:value={typed}
							label={voiceLogCopy.typeLabel}
							placeholder={voiceLogCopy.typePlaceholder}
							inputClass="text-17 font-medium"
							enterkeyhint="send"
						/>
						<Button
							type="submit"
							variant="primary"
							size="l"
							full
							class="mt-3"
							disabled={!canSubmitTyped}
						>
							{voiceLogCopy.send}
						</Button>
					</form>
					<Button variant="tonal-green" size="m" full onclick={() => (textOpen = false)}>
						{voiceLogCopy.backToSpeak}
					</Button>
				</div>
			{/if}
		{:else if phase === 'processing'}
			<div class="m-auto flex flex-col items-center gap-4" aria-live="polite">
				<span
					class="flex size-16 items-center justify-center rounded-pill bg-mint-50 text-green-700"
				>
					<Icon name="giong-noi" size={30} strokeWidth={1.75} />
				</span>
				<p class="m-0 text-18 leading-[25px] font-medium text-ink-2">
					{voiceLogCopy.processing}
				</p>
			</div>
		{:else if phase === 'confirm' && draft}
			<div class="mt-3 flex w-full max-w-[358px] flex-col gap-3 text-left">
				<p class="m-0 text-center text-15 leading-[22px] text-ink-2">“{transcript}”</p>
				<DraftConfirmationCard
					{draft}
					contextLabel={voiceLogCopy.confirmContext}
					onConfirm={saveDraft}
					onEdit={editTranscript}
					onCancel={() => resetListening('log')}
				/>
			</div>
		{:else if phase === 'answer' && answer}
			<div class="mt-3 flex w-full max-w-[358px] flex-col gap-3 text-left">
				<p class="m-0 text-center text-15 leading-[22px] text-ink-2">“{transcript}”</p>
				<AiAnswerCard
					data={answer}
					actions={[
						{
							label: voiceLogCopy.askAnother,
							icon: 'giong-noi',
							variant: 'tonal-green',
							onclick: () => resetListening('ask'),
						},
					]}
				/>
				<Button
					variant="primary"
					size="l"
					full
					onclick={() => goBack(resolve(voiceRoutes.home))}
				>
					{voiceLogCopy.goHome}
				</Button>
			</div>
		{:else if phase === 'saved'}
			<div class="m-auto flex w-full max-w-[340px] flex-col items-center gap-3">
				<span
					class="flex size-[72px] items-center justify-center rounded-pill bg-mint-100 text-green-700"
				>
					<Icon name="check" size={36} strokeWidth={2.6} />
				</span>
				<h2 class="m-0 text-24 leading-8 font-semibold text-ink">{voiceLogCopy.savedTitle}</h2>
				<p class="m-0 text-16 leading-6 text-ink-3">{voiceLogCopy.savedBody}</p>
				<p class="m-0 text-15 leading-[22px] text-ink-2">“{transcript}”</p>
				<div class="mt-4 flex w-full flex-col gap-2.5">
					<Button
						variant="primary"
						size="l"
						full
						onclick={() => goBack(resolve(voiceRoutes.home))}
					>
						{voiceLogCopy.goHome}
					</Button>
					<Button variant="tonal-green" size="l" full onclick={() => resetListening('log')}>
						{voiceLogCopy.recordAgain}
					</Button>
				</div>
			</div>
		{/if}
	</main>
</div>
