<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { Button, Icon, InlineBanner, TextField } from '#lib/components';
	import {
		type AiAction,
		AiAnswerCard,
		type AiAnswerData,
		answerSpeechText,
		toAiAnswerData,
	} from '#lib/features/assistant';
	import {
		AssistantQuestionBubble,
		type CaptureChoice,
		CaptureStatusBanner,
		captureCopy,
		createCaptureStore,
		DraftConfirmationCard,
		DraftEditSheet,
		isSafetyBlockedSession,
		missingSlotForSession,
		UserTranscriptBubble,
	} from '#lib/features/capture';
	import { api, apiErrorMessage } from '#lib/kernel/api';
	import type {
		CaptureSessionResponse,
		SubmitCaptureTurnRequest,
	} from '#lib/kernel/api/types';
	import { goBack } from '#lib/kernel/navigation/app-navigation';
	import { API_BASE_URL } from '$app/env/public';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { voiceLogCopy, voiceRoutes } from '../constants';
	import VoiceWaveform from './voice-waveform.svelte';

	type Phase = 'listening' | 'processing' | 'clarify' | 'confirm' | 'answer' | 'saved' | 'blocked';

	interface EditTarget {
		draftId: string;
		path: string;
		fieldLabel: string;
		value: string;
		allowText: boolean;
		options: CaptureChoice[];
	}

	const initialQuery = page.url.searchParams.get('q')?.trim() ?? '';
	const capture = createCaptureStore(api);

	let isQuestion = $state(Boolean(initialQuery));
	let phase = $state<Phase>('listening');
	let transcript = $state(initialQuery);
	let textOpen = $state(false);
	let typed = $state('');
	let answer = $state<AiAnswerData | null>(null);
	let answerId = $state<string | null>(null);
	let answerError = $state('');
	let speaking = $state(false);
	let readAloudError = $state('');
	let audio: HTMLAudioElement | null = null;

	let micError = $state('');
	let turnError = $state('');
	let blockedMessage = $state('');
	let clarifyingQuestion = $state('');
	let clarifyOptions = $state<CaptureChoice[]>([]);
	let clarifySlot = $state<string | undefined>(undefined);
	let clarifySelected = $state('');
	let editOpen = $state(false);
	let editTarget = $state<EditTarget | null>(null);

	let recorder: MediaRecorder | undefined;
	let stream: MediaStream | undefined;
	let chunks: Blob[] = [];
	let recordingPending = false;
	let stopRequested = false;
	let disposed = false;

	const draft = $derived(capture.draft);
	const canSubmitTyped = $derived(typed.trim().length > 0);
	const answerActions = $derived.by((): AiAction[] => {
		const actions: AiAction[] = [];
		if (
			answer &&
			(answer.answerKind === 'FALLBACK' ||
				answer.answerKind === 'ESCALATE' ||
				answer.answerKind === 'REFUSED')
		) {
			actions.push({
				label: voiceLogCopy.askExpert,
				icon: 'chuyen-gia',
				variant: 'tonal-green',
				onclick: () => void goto(resolve(voiceRoutes.expert)),
			});
		}
		actions.push({
			label: voiceLogCopy.askAnother,
			icon: 'giong-noi',
			variant: 'tonal-green',
			onclick: () => resetQuestion(),
		});
		return actions;
	});

	function stopAudio(): void {
		if (audio) {
			audio.onended = null;
			audio.onerror = null;
			audio.pause();
			audio = null;
		}
		speaking = false;
	}

	function stopStream(): void {
		if (stream) {
			for (const track of stream.getTracks()) track.stop();
		}
		stream = undefined;
	}

	function detachRecorder(): void {
		recordingPending = false;
		stopRequested = false;
		if (recorder) {
			recorder.ondataavailable = null;
			recorder.onstop = null;
			if (recorder.state === 'recording') {
				try {
					recorder.stop();
				} catch {
					// Recorder already stopped; nothing to clean up.
				}
			}
		}
		recorder = undefined;
		chunks = [];
		stopStream();
	}

	async function startRecording(): Promise<void> {
		if (disposed || isQuestion || phase !== 'listening' || textOpen || recorder || recordingPending) {
			return;
		}
		micError = '';
		if (
			typeof navigator === 'undefined' ||
			!navigator.mediaDevices?.getUserMedia ||
			typeof MediaRecorder === 'undefined'
		) {
			micError = voiceLogCopy.micUnavailable;
			textOpen = true;
			return;
		}
		recordingPending = true;
		try {
			const media = await navigator.mediaDevices.getUserMedia({ audio: true });
			recordingPending = false;
			if (disposed || isQuestion || phase !== 'listening' || textOpen) {
				for (const track of media.getTracks()) track.stop();
				return;
			}
			stream = media;
			chunks = [];
			const mediaRecorder = new MediaRecorder(media);
			recorder = mediaRecorder;
			mediaRecorder.ondataavailable = (event) => {
				if (event.data.size > 0) chunks.push(event.data);
			};
			mediaRecorder.onstop = () => {
				const blob = new Blob(chunks, { type: mediaRecorder.mimeType || 'audio/webm' });
				recorder = undefined;
				chunks = [];
				stopStream();
				stopRequested = false;
				if (blob.size === 0) {
					micError = voiceLogCopy.micUnavailable;
					textOpen = true;
					return;
				}
				void handleAudio(blob);
			};
			mediaRecorder.start();
			if (stopRequested) {
				stopRequested = false;
				mediaRecorder.stop();
			}
		} catch {
			recordingPending = false;
			recorder = undefined;
			stopStream();
			micError = voiceLogCopy.micUnavailable;
			textOpen = true;
		}
	}

	function stopListening(): void {
		if (isQuestion) {
			void processQuestion(transcript || voiceLogCopy.sampleQuestion);
			return;
		}
		if (textOpen) return;
		if (recorder && recorder.state === 'recording') {
			recorder.stop();
			return;
		}
		if (recordingPending) {
			stopRequested = true;
			return;
		}
		textOpen = true;
	}

	async function handleAudio(blob: Blob): Promise<void> {
		phase = 'processing';
		turnError = '';
		capture.clearError();
		try {
			const result = await api.transcribeAudio(blob);
			transcript = result.transcript;
			const next = await capture.submitTurn({
				modality: 'VOICE',
				transcript: result.transcript,
			});
			applySession(next);
		} catch (cause) {
			turnError = apiErrorMessage(cause);
			phase = 'listening';
			textOpen = true;
		}
	}

	async function processQuestion(text: string): Promise<void> {
		const value = text.trim();
		if (!value) return;
		transcript = value;
		textOpen = false;
		phase = 'processing';
		answer = null;
		answerId = null;
		answerError = '';
		readAloudError = '';
		stopAudio();
		try {
			const response = await api.askAdvisoryQuestion({
				question: value,
				modality: 'TEXT',
				screen: 'voice',
			});
			answerId = response.answerId;
			answer = toAiAnswerData(response, value);
			phase = 'answer';
		} catch (cause) {
			answerError = apiErrorMessage(cause);
			phase = 'answer';
		}
	}

	async function submitFeedback(value: 'useful' | 'not-useful'): Promise<void> {
		if (!answerId) throw new Error(voiceLogCopy.answerUnavailable);
		await api.submitAdvisoryFeedback(answerId, {
			rating: value === 'useful' ? 'USEFUL' : 'NOT_USEFUL',
		});
	}

	async function readAloud(): Promise<void> {
		if (speaking) {
			stopAudio();
			return;
		}
		if (!answer) return;
		readAloudError = '';
		speaking = true;
		try {
			const result = await api.synthesizeSpeech({ text: answerSpeechText(answer) });
			if (!speaking) return;
			const origin = new URL(API_BASE_URL, window.location.origin).origin;
			const audioUrl = new URL(result.audio.url, origin).toString();
			stopAudio();
			const player = new Audio(audioUrl);
			audio = player;
			player.onended = () => {
				if (audio === player) stopAudio();
			};
			player.onerror = () => {
				if (audio === player) stopAudio();
			};
			speaking = true;
			await player.play();
		} catch (cause) {
			stopAudio();
			readAloudError = apiErrorMessage(cause);
		}
	}

	function applySession(next: CaptureSessionResponse | null): void {
		if (!next) {
			phase = 'listening';
			return;
		}
		if (next.state === 'DISCARDED') {
			blockedMessage =
				next.assistantQuestion ||
				(isSafetyBlockedSession(next) ? voiceLogCopy.blockedFallback : voiceLogCopy.captureErrorTitle);
			phase = 'blocked';
			return;
		}
		if (next.state === 'CONFIRMING' && next.drafts.length > 0) {
			editOpen = false;
			editTarget = null;
			phase = 'confirm';
			return;
		}
		if (next.assistantQuestion) {
			clarifyingQuestion = next.assistantQuestion;
			clarifyOptions = (next.options ?? []).map((option) => ({
				value: option.value,
				label: option.label,
			}));
			clarifySlot = missingSlotForSession(next);
			clarifySelected = '';
			turnError = '';
			phase = 'clarify';
			return;
		}
		if (next.drafts.length > 0) {
			phase = 'confirm';
			return;
		}
		phase = 'listening';
	}

	async function runTurn(input: SubmitCaptureTurnRequest): Promise<void> {
		const previousPhase = phase;
		phase = 'processing';
		turnError = '';
		capture.clearError();
		try {
			const next = await capture.submitTurn(input);
			applySession(next);
		} catch (cause) {
			turnError = apiErrorMessage(cause);
			phase = previousPhase === 'clarify' ? 'clarify' : 'listening';
			if (phase === 'listening') textOpen = true;
		}
	}

	async function submitTyped(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		const value = typed.trim();
		if (!value) return;
		typed = '';
		textOpen = false;
		if (isQuestion) {
			await processQuestion(value);
			return;
		}
		transcript = value;
		await runTurn({ modality: 'TEXT', text: value });
	}

	async function chooseClarify(value: string | string[]): Promise<void> {
		const selected = Array.isArray(value) ? value[0] : value;
		if (!selected) return;
		clarifySelected = selected;
		const option = clarifyOptions.find((item) => item.value === selected);
		const label = option?.label ?? selected;
		const input: SubmitCaptureTurnRequest = clarifySlot
			? { modality: 'CHIP', chip: { slot: clarifySlot, value: selected, label } }
			: { modality: 'TEXT', text: label };
		phase = 'processing';
		turnError = '';
		capture.clearError();
		try {
			const next = await capture.submitTurn(input);
			applySession(next);
		} catch (cause) {
			turnError = apiErrorMessage(cause);
			phase = 'clarify';
		}
	}

	async function confirmDraft(): Promise<void> {
		try {
			const result = await capture.confirm();
			if (result) phase = 'saved';
		} catch {
			phase = 'confirm';
		}
	}

	async function reloadDraft(): Promise<void> {
		try {
			const next = await capture.reload();
			applySession(next);
		} catch {
			phase = 'confirm';
		}
	}

	async function cancelDraft(): Promise<void> {
		try {
			await capture.cancel();
		} catch {
			// Cancel is best-effort; the local draft is reset regardless.
		}
		resetCapture();
	}

	function openEdit(bundleIndex: number): void {
		const current = capture.session;
		const item = current?.drafts[bundleIndex];
		if (!item) return;
		const payload = item.payload;
		if (item.entityType === 'PRODUCTION_UNIT') {
			editTarget = {
				draftId: item.draftId,
				path: 'speciesId',
				fieldLabel: captureCopy.editor.species,
				value: String(payload.speciesLabel ?? payload.speciesId ?? ''),
				allowText: true,
				options: [],
			};
		} else if (item.entityType === 'SITE') {
			editTarget = {
				draftId: item.draftId,
				path: 'name',
				fieldLabel: captureCopy.editor.siteName,
				value: String(payload.name ?? ''),
				allowText: true,
				options: [],
			};
		} else if (payload.intent === 'log_care_event') {
			editTarget = {
				draftId: item.draftId,
				path: 'eventType',
				fieldLabel: captureCopy.editor.activity,
				value: String(payload.eventType ?? ''),
				allowText: false,
				options: captureCopy.editor.careOptions.map((option) => ({
					value: option.value,
					label: option.label,
				})),
			};
		} else {
			editTarget = {
				draftId: item.draftId,
				path: 'note',
				fieldLabel: captureCopy.editor.note,
				value: String(payload.note ?? ''),
				allowText: true,
				options: [],
			};
		}
		editOpen = true;
	}

	async function applyEdit(value: string, source: 'user_chip' | 'user_text'): Promise<void> {
		const target = editTarget;
		if (!target) return;
		editOpen = false;
		try {
			const next = await capture.correctField({
				draftId: target.draftId,
				path: target.path,
				value,
				source,
			});
			if (next) applySession(next);
		} catch {
			phase = 'confirm';
		}
	}

	function resetCapture(): void {
		stopAudio();
		detachRecorder();
		capture.reset();
		isQuestion = false;
		transcript = '';
		typed = '';
		textOpen = false;
		micError = '';
		turnError = '';
		blockedMessage = '';
		clarifyingQuestion = '';
		clarifyOptions = [];
		clarifySlot = undefined;
		clarifySelected = '';
		editOpen = false;
		editTarget = null;
		phase = 'listening';
		void startRecording();
	}

	function resetQuestion(): void {
		stopAudio();
		detachRecorder();
		isQuestion = true;
		transcript = voiceLogCopy.sampleQuestion;
		typed = '';
		textOpen = false;
		answer = null;
		answerId = null;
		answerError = '';
		readAloudError = '';
		phase = 'listening';
	}

	function openTyping(): void {
		if (!isQuestion) detachRecorder();
		typed = isQuestion ? transcript : '';
		textOpen = true;
	}

	function closeTyping(): void {
		textOpen = false;
		if (!isQuestion && phase === 'listening') void startRecording();
	}

	onMount(() => {
		if (!isQuestion) void startRecording();
	});

	onDestroy(() => {
		disposed = true;
		stopAudio();
		detachRecorder();
	});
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
			{#if micError || turnError}
				<div class="mt-4 w-full max-w-[358px] text-left">
					{#if micError}
						<InlineBanner tone="warn" title="Chưa mở được mic" description={micError} />
					{/if}
					{#if turnError}
						<InlineBanner
							tone="danger"
							title={voiceLogCopy.captureErrorTitle}
							description={turnError}
						/>
					{/if}
				</div>
			{/if}
			{#if !textOpen}
				<p class="m-0 mt-10 text-18 leading-[25px] text-ink-2">{voiceLogCopy.listening}</p>
				{#if isQuestion && transcript}
					<p class="m-0 mt-[18px] max-w-[340px] text-24 leading-[34px] font-medium text-ink">
						“{transcript}”
					</p>
				{:else}
					<p class="m-0 mt-[18px] max-w-[340px] text-16 leading-6 text-ink-3">
						{voiceLogCopy.listeningHint}
					</p>
				{/if}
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
					<Button variant="tonal-green" size="m" full onclick={closeTyping}>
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
		{:else if phase === 'clarify'}
			<div class="mt-3 flex w-full max-w-[358px] flex-col gap-3 text-left">
				{#if transcript}
					<UserTranscriptBubble text={transcript} />
				{/if}
				<CaptureStatusBanner status="transcribed" />
				<AssistantQuestionBubble
					question={clarifyingQuestion}
					chips={clarifyOptions}
					value={clarifySelected}
					maxCandidates={clarifyOptions.length}
					allowSkip={false}
					onChoose={chooseClarify}
					onFallback={() => (textOpen = true)}
				/>
				{#if turnError}
					<InlineBanner
						tone="danger"
						title={voiceLogCopy.captureErrorTitle}
						description={turnError}
					/>
				{/if}
				{#if textOpen}
					<form class="flex flex-col gap-2" onsubmit={submitTyped} novalidate>
						<TextField
							bind:value={typed}
							label={voiceLogCopy.typeLabel}
							placeholder={voiceLogCopy.typePlaceholder}
							inputClass="text-17 font-medium"
							enterkeyhint="send"
						/>
						<Button type="submit" variant="primary" size="l" full disabled={!canSubmitTyped}>
							{voiceLogCopy.send}
						</Button>
					</form>
				{/if}
			</div>
		{:else if phase === 'confirm' && draft}
			<div class="mt-3 flex w-full max-w-[358px] flex-col gap-3 text-left">
				{#if transcript}
					<p class="m-0 text-center text-15 leading-[22px] text-ink-2">“{transcript}”</p>
				{/if}
				<DraftConfirmationCard
					{draft}
					contextLabel={voiceLogCopy.confirmContext}
					loading={capture.loading}
					stale={capture.stale}
					error={capture.error || undefined}
					onConfirm={confirmDraft}
					onEdit={openEdit}
					onCancel={cancelDraft}
					onReload={reloadDraft}
				/>
			</div>
		{:else if phase === 'blocked'}
			<div class="m-auto flex w-full max-w-[340px] flex-col items-center gap-3">
				{#if transcript}
					<UserTranscriptBubble text={transcript} />
				{/if}
				<InlineBanner
					tone="danger"
					title={voiceLogCopy.blockedTitle}
					description={blockedMessage || voiceLogCopy.blockedFallback}
				/>
				<div class="mt-4 flex w-full flex-col gap-2.5">
					<Button variant="primary" size="l" full onclick={resetCapture}>
						{voiceLogCopy.retry}
					</Button>
					<Button
						variant="tonal-green"
						size="l"
						full
						onclick={() => goBack(resolve(voiceRoutes.home))}
					>
						{voiceLogCopy.goHome}
					</Button>
				</div>
			</div>
		{:else if phase === 'answer'}
			<div class="mt-3 flex w-full max-w-[358px] flex-col gap-3 text-left">
				<p class="m-0 text-center text-15 leading-[22px] text-ink-2">“{transcript}”</p>
				<AiAnswerCard
					data={answer ?? undefined}
					error={answerError || undefined}
					speaking={speaking}
					onRetry={() => void processQuestion(transcript)}
					onReadAloud={answer ? () => void readAloud() : undefined}
					onFeedback={answerId ? submitFeedback : undefined}
					actions={answer ? answerActions : []}
				/>
				{#if readAloudError}
					<InlineBanner
						tone="danger"
						title={voiceLogCopy.readAloudErrorTitle}
						description={readAloudError}
					/>
				{/if}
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
				{#if transcript}
					<p class="m-0 text-15 leading-[22px] text-ink-2">“{transcript}”</p>
				{/if}
				<div class="mt-4 flex w-full flex-col gap-2.5">
					<Button
						variant="primary"
						size="l"
						full
						onclick={() => goBack(resolve(voiceRoutes.home))}
					>
						{voiceLogCopy.goHome}
					</Button>
					<Button variant="tonal-green" size="l" full onclick={resetCapture}>
						{voiceLogCopy.recordAgain}
					</Button>
				</div>
			</div>
		{/if}
	</main>
</div>

<DraftEditSheet
	bind:open={editOpen}
	title={captureCopy.editor.title}
	fieldLabel={editTarget?.fieldLabel ?? ''}
	options={editTarget?.options ?? []}
	value={editTarget?.value ?? ''}
	allowText={editTarget?.allowText ?? true}
	allowSkip={false}
	onchoose={applyEdit}
	oncancel={() => (editOpen = false)}
/>
