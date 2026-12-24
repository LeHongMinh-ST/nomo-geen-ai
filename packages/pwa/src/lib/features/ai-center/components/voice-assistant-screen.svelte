<script lang="ts">
	import { onDestroy, onMount, tick, untrack } from 'svelte';
	import { BasicInput, BottomSheet, Button, Icon, InlineBanner, Logo, NgIcon, StatusEdge, Toast } from '#lib/components';
	import { AiAnswerCard, ChatHistoryList, createReadAloud } from '#lib/features/assistant';
	import { authState, refreshHousehold } from '#lib/features/auth';
	import { OptionChipGroup, takeCapturedPhoto } from '#lib/features/capture';
	import {
		diagnosisCopy,
		diagnosisDomainCopy,
		pickCapturedImageFile,
		pickImageFile,
		previewUrlForBlob,
		revokePreviewUrl,
	} from '#lib/features/diagnosis';
	import { type ApiClient, type AssistantModality, api } from '#lib/kernel/api';
	import { goBack, goBackTo } from '#lib/kernel/navigation/app-navigation';
	import { isNavigatorOnline } from '#lib/offline';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { aiCenterCopy, aiCenterRoutes } from '../ai-center-constants';
	import { createAiCenterController } from '../ai-center-controller.svelte';
	import {
		type AssistantTurn,
		blockedDescription,
		blockedReasonLabel,
		historyItemFromConversation,
	} from '../assistant-conversation';
	import { initialQuestionFromSearch } from '../initial-question';
	import { turnSpeechText } from '../turn-speech';
	import { createVoiceInput } from '../voice-input.svelte';
	import DiagnosisPhotoBubble from './DiagnosisPhotoBubble.svelte';
	import DiagnosisTurnCard from './DiagnosisTurnCard.svelte';
	import ProposalCard from './ProposalCard.svelte';
	import VoiceWaveform from './VoiceWaveform.svelte';

	interface Props {
		client?: ApiClient;
	}

	let { client }: Props = $props();
	const apiClient = untrack(() => client ?? api);
	const screenCopy = aiCenterCopy.voiceScreen;
	const controller = createAiCenterController(apiClient, {
		loadOutbox: async () => (await import('#lib/offline')).appOutbox,
		unitId: untrack(() => page.url.searchParams.get('unitId') ?? undefined),
	});
	const readAloud = createReadAloud(() => apiClient);
	const readAloudSupported =
		typeof Audio !== 'undefined' ||
		(typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined');
	const greetingId = 'greeting';
	let preferBrowserSpeech = $state(false);
	const voiceInput = createVoiceInput({
		transcribe: (blob) => apiClient.transcribeAudio(blob),
		onInterim: (transcript) => {
			question = transcript;
		},
		preferBrowserSpeech: () => preferBrowserSpeech,
		onTranscript: (transcript) => {
			// Không chờ câu trả lời: mic phải nói tiếp được trong lúc AI đang nghĩ.
			void sendText(transcript, 'VOICE');
		},
	});

	let stage = $state<'listening' | 'answer'>('listening');
	let question = $state('');
	let waiting = $state<Array<{ text: string; modality: AssistantModality }>>([]);
	let draft = $state('');
	let typing = $state(false);
	let followUp = $state('');
	let historyOpen = $state(false);
	let openingId = $state<string | null>(null);
	let failedConversationId = $state<string | null>(null);
	let photoOpen = $state(false);
	let photoFile = $state<File | null>(null);
	let photoFilename = $state('');
	let photoPreviewUrl = $state('');
	const photoDomain = (() => {
		const field = (page.url.searchParams.get('field') ?? '').trim().toLowerCase();
		if (field === 'livestock' || field === 'chan-nuoi') return 'LIVESTOCK' as const;
		if (field === 'aqua' || field === 'aquaculture' || field === 'thuy-san') {
			return 'AQUA' as const;
		}
		if (field === 'crop' || field === 'trong-trot') return 'CROP' as const;
		return undefined;
	})();
	const photoDomainCopy = $derived(
		diagnosisDomainCopy[photoDomain ?? 'CROP'] ?? diagnosisDomainCopy.CROP,
	);
	const photoCopy = aiCenterCopy.diagnosis;
	const photoSheetCopy = $derived(
		photoDomain
			? screenCopy.photoDomain[photoDomain]
			: { title: photoCopy.sheetTitle, description: photoCopy.sheetDescription },
	);
	let scrollEl = $state<HTMLElement | null>(null);
	let online = $state(isNavigatorOnline());
	let toastOpen = $state(false);
	let toastMessage = $state('');
	let toastTone = $state<'warn' | 'danger'>('danger');
	let toastAction = $state<{ label?: string; run?: () => void }>({});

	const historyItems = $derived(controller.history.map(historyItemFromConversation));
	const suggestions = aiCenterCopy.starterQuestions.slice(0, 3);
	const recording = $derived(
		voiceInput.status === 'recording' || voiceInput.status === 'requesting',
	);
	const transcribing = $derived(voiceInput.status === 'transcribing');
	const SLOW_TRANSCRIBE_MS = 4000;
	let transcribeSlow = $state(false);
	const transcribingText = $derived(
		transcribeSlow ? aiCenterCopy.mic.transcribingSlow : aiCenterCopy.mic.transcribing,
	);
	let elapsedSeconds = $state(0);
	const listenTimeLabel = $derived(
		`${Math.floor(elapsedSeconds / 60)}:${String(elapsedSeconds % 60).padStart(2, '0')}`,
	);
	const greetingSpeaking = $derived(readAloud.speaking(greetingId));

	$effect(() => {
		if (!recording) {
			elapsedSeconds = 0;
			return;
		}
		const timer = setInterval(() => {
			elapsedSeconds += 1;
		}, 1000);
		return () => clearInterval(timer);
	});

	$effect(() => {
		if (!transcribing) return;
		const timer = setTimeout(() => {
			transcribeSlow = true;
		}, SLOW_TRANSCRIBE_MS);
		return () => {
			clearTimeout(timer);
			transcribeSlow = false;
		};
	});

	$effect(() => {
		const micError = voiceInput.error;
		const answerError = controller.error;
		if (micError) {
			toastMessage = `${aiCenterCopy.mic.errorTitle}: ${micError}`;
			toastTone = 'warn';
			toastAction = {};
			toastOpen = true;
			untrack(() => announce('notice', micError));
			return;
		}
		if (answerError) {
			toastMessage = `${aiCenterCopy.errorTitle}: ${answerError}`;
			toastTone = 'danger';
			toastAction = { label: aiCenterCopy.retry, run: () => void narrate(controller.retryLast()) };
			toastOpen = true;
			untrack(() => announce('notice', `${aiCenterCopy.errorTitle}. ${answerError}`));
		}
	});

	function handleOnline(): void {
		online = true;
	}

	function handleOffline(): void {
		online = false;
	}

	$effect(() => {
		void controller.turns.length;
		void controller.sending;
		void transcribing;
		if (!scrollEl) return;
		const container = scrollEl;
		requestAnimationFrame(() => {
			const userTurns = container.querySelectorAll<HTMLElement>('[data-user-turn]');
			const anchor = userTurns[userTurns.length - 1];
			if (anchor) {
				container.scrollTop = Math.max(0, anchor.offsetTop - 12);
				return;
			}
			container.scrollTop = container.scrollHeight;
		});
	});

	// Câu nói trong lúc AI đang trả lời được giữ lại, gửi ngay khi trả lời xong.
	$effect(() => {
		if (controller.sending || controller.error) return;
		const [next, ...rest] = waiting;
		if (!next) return;
		waiting = rest;
		void untrack(() => sendText(next.text, next.modality));
	});

	// AI viết xong câu nào đọc luôn câu đó.
	$effect(() => {
		const last = controller.turns.at(-1);
		if (!last?.partial) return;
		const speech = turnSpeechText(last);
		untrack(() => {
			if (canAutoRead()) void readAloud.follow(last.id, speech);
		});
	});

	// Ảnh chẩn đoán có kết quả sau vài giây: đọc khi ca vừa rời trạng thái đang xử lý.
	const pendingDiagnosis = new Set<string>();
	$effect(() => {
		for (const turn of controller.turns) {
			if (!turn.diagnosis) continue;
			if (!turnSpeechText(turn)) pendingDiagnosis.add(turn.id);
			else if (pendingDiagnosis.delete(turn.id)) untrack(() => startAnswerNarration(turn));
		}
	});

	onMount(() => {
		window.addEventListener('online', handleOnline);
		window.addEventListener('offline', handleOffline);
		online = isNavigatorOnline();
		void apiClient
			.getAsrStatus()
			.then((status) => {
				const forceServer =
					typeof localStorage !== 'undefined' &&
					localStorage.getItem('ng_force_server_asr') === '1';
				preferBrowserSpeech = status.localFallback && !forceServer;
			})
			.catch(() => {});
		const initial = initialQuestionFromSearch(page.url.search);
		if (initial) {
			question = initial;
			void sendText(initial, 'TEXT');
		}
		if (page.url.searchParams.get('stage') === 'answer') stage = 'answer';
		if (page.url.searchParams.get('capture') === '1') {
			openPhotoSheet();
		} else if (page.url.searchParams.get('history') === '1') {
			openHistory();
		}
		if (
			!initial &&
			stage === 'listening' &&
			page.url.searchParams.get('capture') !== '1' &&
			page.url.searchParams.get('history') !== '1'
		) {
			announce(greetingId, aiCenterCopy.greetingSpeech);
		}
	});

	onDestroy(() => {
		window.removeEventListener('online', handleOnline);
		window.removeEventListener('offline', handleOffline);
		readAloud.stop();
		voiceInput.cancel();
		revokePreviewUrl(photoPreviewUrl);
		controller.dispose();
	});

	function readGreeting(): void {
		void readAloud.toggle(greetingId, aiCenterCopy.greetingSpeech);
	}

	function startAnswerNarration(turn: AssistantTurn | null): void {
		if (!turn || !canAutoRead()) return;
		const speech = turnSpeechText(turn);
		if (speech.trim()) void readAloud.follow(turn.id, speech, true);
	}

	/** Tự đọc khi người dùng bật "Đọc to câu trả lời" và họ không đang nói câu khác. */
	function canAutoRead(): boolean {
		return (
			authState.session?.household.voiceEnabled !== false &&
			voiceInput.status === 'idle' &&
			waiting.length === 0
		);
	}

	function announce(id: string, speech: string): void {
		if (canAutoRead()) void readAloud.say(id, speech);
	}

	function toggleProposalRead(turn: AssistantTurn, speech: string): void {
		void readAloud.toggle(turn.id, speech);
	}

	function toggleAnswerRead(turn: AssistantTurn): void {
		if (!turn.answer && !turn.readAnswer) return;
		void readAloud.toggle(turn.id, turnSpeechText(turn));
	}

	async function sendText(
		value: string,
		modality: AssistantModality = 'TEXT',
	): Promise<void> {
		const text = value.trim();
		if (!text) return;
		question = '';
		draft = '';
		typing = false;
		if (controller.sending) {
			waiting = [...waiting, { text, modality }];
			return;
		}
		voiceInput.clearError();
		readAloud.stop();
		stage = 'answer';
		await narrate(controller.sendMessage(text, modality));
	}

	async function narrate(reply: Promise<AssistantTurn | null>): Promise<void> {
		readAloud.stop();
		const turn = await reply;
		// Lỗi trả về null và đã được đọc cùng thông báo lỗi; câu kế đã gửi thì không đọc câu cũ.
		if (turn && !controller.sending) startAnswerNarration(turn);
	}

	function submitTyped(): void {
		const text = draft.trim();
		if (!text) return;
		question = text;
		void sendText(text, 'TEXT');
	}

	function submitFollowUp(event: SubmitEvent): void {
		event.preventDefault();
		const text = followUp.trim();
		if (!text) {
			toggleVoice();
			return;
		}
		followUp = '';
		void sendText(text, 'TEXT');
	}

	function startTyping(): void {
		typing = true;
		draft = question;
		readAloud.stop();
		voiceInput.cancel();
	}

	function primaryAction(): void {
		if (typing) {
			submitTyped();
			return;
		}
		if (voiceInput.status === 'recording' || voiceInput.status === 'requesting') {
			voiceInput.stop();
			return;
		}
		if (voiceInput.status === 'transcribing') return;
		voiceInput.clearError();
		readAloud.stop();
		void voiceInput.start();
	}

	function toggleVoice(): void {
		if (voiceInput.status === 'recording' || voiceInput.status === 'requesting') {
			voiceInput.stop();
			return;
		}
		if (voiceInput.status === 'transcribing') return;
		voiceInput.clearError();
		readAloud.stop();
		void voiceInput.start();
	}

	function startNewConversation(): void {
		voiceInput.cancel();
		voiceInput.clearError();
		readAloud.stop();
		waiting = [];
		controller.startNewConversation();
		question = '';
		draft = '';
		followUp = '';
		typing = false;
		stage = 'listening';
		historyOpen = false;
		failedConversationId = null;
	}

	function clarifyChoices(turn: AssistantTurn) {
		return (turn.clarification?.options ?? []).map((option) => ({
			value: option.value,
			label: option.label,
		}));
	}

	function chooseClarify(turn: AssistantTurn, value: string | string[]): void {
		const selected = Array.isArray(value) ? value[0] : value;
		if (!selected) return;
		const option = turn.clarification?.options.find((item) => item.value === selected);
		void narrate(controller.chooseClarification(option ?? { value: selected, label: selected }));
	}

	/** Nói "không phải…" tạo thẻ mới cho cùng bản nháp; chỉ thẻ cuối còn bấm được. */
	function isCurrentProposal(turn: AssistantTurn): boolean {
		return (
			controller.turns.findLast(
				(item) => item.kind === 'PROPOSAL' && item.captureSessionId === turn.captureSessionId,
			)?.id === turn.id
		);
	}

	/** Câu trả lời sau thẻ về cùng bản nháp: có thể vừa lưu hoặc hủy bằng lời. */
	function proposalRevision(turn: AssistantTurn): string | undefined {
		const later = controller.turns.findLast(
			(item) => item.kind === 'ANSWER' && item.captureSessionId === turn.captureSessionId,
		);
		return later && controller.turns.indexOf(later) > controller.turns.indexOf(turn)
			? later.id
			: undefined;
	}

	function deferClarify(turn: AssistantTurn): void {
		if (!turn.captureSessionId || controller.sending) return;
		void narrate(controller.chooseClarification({ value: 'defer', label: screenCopy.defer }));
	}

	async function editUnderstanding(turn: AssistantTurn): Promise<void> {
		const original = turn.understanding?.heard ?? turn.text;
		followUp = original;
		await tick();
		const input = document.querySelector<HTMLInputElement>('[data-follow-up-input]');
		input?.focus();
		input?.setSelectionRange(original.length, original.length);
	}

	async function submitFeedback(
		turn: AssistantTurn,
		value: 'useful' | 'not-useful',
	): Promise<void> {
		if (!turn.answerId) throw new Error(aiCenterCopy.feedbackError);
		await apiClient.submitAdvisoryFeedback(turn.answerId, {
			rating: value === 'useful' ? 'USEFUL' : 'NOT_USEFUL',
		});
	}

	function openHistory(): void {
		historyOpen = true;
		failedConversationId = null;
		void controller.loadHistory();
	}

	async function selectConversation(item: { id: string }): Promise<void> {
		failedConversationId = null;
		openingId = item.id;
		waiting = [];
		readAloud.stop();
		voiceInput.cancel();
		const opened = await controller.openConversation(item.id);
		openingId = null;
		if (opened) {
			historyOpen = false;
			stage = 'answer';
		} else {
			failedConversationId = item.id;
		}
	}

	function resetPhotoDraft(): void {
		revokePreviewUrl(photoPreviewUrl);
		photoPreviewUrl = '';
		photoFile = null;
		photoFilename = '';
	}

	function openPhotoSheet(): void {
		resetPhotoDraft();
		const captured = takeCapturedPhoto();
		if (captured) {
			photoFile = captured.file;
			photoFilename = captured.filename;
			photoPreviewUrl = previewUrlForBlob(captured.file);
		}
		photoOpen = true;
	}

	async function choosePhotoSource(source: 'camera' | 'gallery'): Promise<void> {
		try {
			const file = source === 'camera' ? await pickCapturedImageFile() : await pickImageFile();
			if (!file) return;
			revokePreviewUrl(photoPreviewUrl);
			photoFile = file;
			photoFilename = file.name || diagnosisCopy.camera.photoFilename;
			photoPreviewUrl = previewUrlForBlob(file);
		} catch {
			clearSelectedPhoto();
		}
	}

	function clearSelectedPhoto(): void {
		revokePreviewUrl(photoPreviewUrl);
		photoPreviewUrl = '';
		photoFile = null;
		photoFilename = '';
	}

	async function submitPhoto(): Promise<void> {
		const file = photoFile;
		if (!file) return;
		const filename = photoFilename || diagnosisCopy.camera.photoFilename;
		photoOpen = false;
		resetPhotoDraft();
		stage = 'answer';
		await controller.scanPhoto({
			file,
			filename,
			...(photoDomain ? { domain: photoDomain } : {}),
		});
	}

	function openCaseDetail(caseId: string): void {
		if (!caseId) return;
		void goto(`${resolve(aiCenterRoutes.diagnosis)}?case=${encodeURIComponent(caseId)}`);
	}
</script>

{#snippet understandingNote(turn: AssistantTurn)}
	{#if turn.understanding}
		{@const understanding = turn.understanding}
		<div
			role="note"
			style="align-self:flex-end;max-width:300px;display:flex;flex-direction:column;gap:4px;padding:0 4px;font-size:13px;line-height:18px;color:#33432F;"
		>
			<span>
				{aiCenterCopy.understanding.label}:
				{#if understanding.corrections.length > 0}
					{understanding.corrections.map((item) => `${item.from} → ${item.to}`).join(', ')}
				{/if}
				{#if understanding.unit?.source === 'CONTEXT'}
					{understanding.corrections.length > 0 ? ' · ' : ''}
					{aiCenterCopy.understanding.contextUnit(understanding.unit.label)}
				{/if}
			</span>
			<button
				type="button"
				class="ng-btn"
				onclick={() => void editUnderstanding(turn)}
				style="align-self:flex-start;min-height:44px;padding:0 12px;border-radius:999px;border:1px solid #DCE6DF;background:#FFFFFF;color:#1B7A34;font-size:13px;"
			>
				{aiCenterCopy.understanding.edit}
			</button>
		</div>
	{/if}
{/snippet}

{#snippet readAnswerCard(turn: AssistantTurn)}
	{#if turn.readAnswer}
		<AiAnswerCard
			data={turn.readAnswer}
			speaking={readAloud.speaking(turn.id)}
			variant="voice"
			onReadAloud={() => toggleAnswerRead(turn)}
		/>
	{/if}
{/snippet}

{#snippet userBubble(text: string, modality?: string)}
	<div
		data-user-turn
		style="align-self:flex-end;max-width:300px;padding:10px 15px 12px;border-radius:20px 20px 6px 20px;background:#1E8B3C;color:#FFFFFF;font-size:16px;line-height:24px;box-sizing:border-box;"
	>
		<span
			style="display:flex;align-items:center;gap:4px;font-size:12px;opacity:0.85;"
		>
			{#if modality === 'VOICE'}
				<NgIcon name="mic" size={13} stroke="#FFFFFF" strokeWidth={2} />
			{/if}
			{modality === 'VOICE' ? screenCopy.userVoice : screenCopy.userAsk}
		</span>
		{text}
	</div>
{/snippet}

{#snippet listenButton(turn: AssistantTurn)}
	{#if readAloudSupported && turnSpeechText(turn)}
		<button
			type="button"
			class="ng-btn"
			onclick={() => void readAloud.toggle(turn.id, turnSpeechText(turn))}
			style="align-self:flex-start;min-height:44px;border-radius:999px;border:1px solid #DCE6DF;background:#FFFFFF;padding:0 16px;font-size:15px;color:#1B7A34;display:flex;align-items:center;gap:8px;"
		>
			<NgIcon
				name={readAloud.speaking(turn.id) ? 'pause' : 'play'}
				size={16}
				stroke="#1B7A34"
				strokeWidth={2}
			/>
			{readAloud.speaking(turn.id) ? screenCopy.answerStopShort : screenCopy.answerReply}
		</button>
	{/if}
{/snippet}

<svelte:head>
	<title>NomoGreen AI - Trợ lý AI</title>
	<meta name="description" content={aiCenterCopy.metaDescription} />
</svelte:head>

<div
	class="ng-frame ng-frame--flow ng-frame--fixed"
	style={stage === 'listening'
		? 'background:linear-gradient(rgb(238,247,252) 0%,rgb(228,245,232) 60%,rgb(246,249,247) 100%);'
		: 'background:#F6F9F7;'}
>
	<StatusEdge color={stage === 'listening' ? '#EEF7FC' : '#F6F9F7'} />
	{#if stage === 'listening'}
		<div class="voice-listen-shell">
			<div class="voice-top-row">
				<button
					type="button"
					class="ng-btn"
					aria-label={aiCenterCopy.backLabel}
					onclick={() => goBack(resolve(aiCenterRoutes.home))}
					style="position:absolute;left:12px;top:2px;width:44px;height:44px;border-radius:999px;background:#FFFFFF;display:flex;align-items:center;justify-content:center;border:0;padding:0;"
				>
					<NgIcon name="chevron-left" size={22} stroke="#10261A" strokeWidth={1.85} />
				</button>

				<button
					type="button"
					class="ng-btn"
					aria-label={greetingSpeaking ? screenCopy.greetingStop : screenCopy.greetingReplay}
					aria-pressed={greetingSpeaking}
					title={greetingSpeaking ? screenCopy.greetingStop : screenCopy.greetingReplay}
					onclick={readGreeting}
					style="position:absolute;right:12px;top:2px;width:44px;height:44px;border-radius:999px;background:#FFFFFF;display:flex;align-items:center;justify-content:center;border:0;padding:0;box-shadow:0 1px 3px rgba(16,38,26,0.06);"
				>
					<Icon name="loa" size={18} strokeWidth={1.85} />
				</button>

				<div aria-hidden="true" style="display:flex;justify-content:center;pointer-events:none;">
					<Logo width={168} />
				</div>
			</div>

			<div class="voice-center">
				<div class="voice-center-inner">
				<div class="voice-hero">
					<div class="voice-hero-inner">
						<button
						type="button"
						class="ng-btn voice-hero-button"
						aria-label={typing
							? screenCopy.sendQuestion
							: recording
								? screenCopy.stopAndSend
								: transcribing
									? screenCopy.transcribing
									: screenCopy.startSpeaking}
						disabled={transcribing}
						onclick={primaryAction}
					>
						{#if typing}
							<svg
								aria-hidden="true"
								width="44"
								height="44"
								viewBox="0 0 24 24"
								fill="none"
								stroke="#FFFFFF"
								stroke-width="2.2"
								stroke-linecap="round"
								stroke-linejoin="round"
							>
								<path d="M5 12h14 M13 6l6 6-6 6" />
							</svg>
						{:else if transcribing}
							<span class="voice-spinner voice-spinner--large" aria-hidden="true"></span>
						{:else}
							<NgIcon name="mic" size={52} stroke="#FFFFFF" strokeWidth={1.9} />
						{/if}
					</button>
				</div>
			</div>

			<div class="voice-wave" aria-hidden="true">
				{#each [[10, 0.7], [22, 0.7], [34, 0.7], [18, 0.55], [40, 0.7], [26, 0.85], [14, 0.85], [30, 0.55], [44, 0.85], [20, 0.85], [32, 0.85], [12, 0.55], [24, 0.55], [16, 0.7]] as [height, opacity], index (index)}
					<span
						class:animate-voice-wave={!transcribing}
						style={`display:block;width:5px;height:${transcribing ? 5 : height}px;border-radius:3px;background:#2E9E47;opacity:${opacity};animation-delay:${index * 70}ms;`}
					></span>
				{/each}
			</div>

			<section class="voice-listen-card">
				<span style="font-size:14px;color:#5F6F66;">
					{typing
						? screenCopy.typingLabel
						: transcribing
							? screenCopy.heardLabel
							: screenCopy.listeningLabel(listenTimeLabel)}
				</span>
				{#if typing}
					<div style="margin-top:6px;">
						<BasicInput
							bind:value={draft}
							aria-label={screenCopy.promptAria}
							placeholder={screenCopy.promptPlaceholder}
							style="font-size:20px;line-height:28px;font-weight:600;"
						/>
					</div>
				{:else}
					<p
						style="margin:4px 0 0;font-size:20px;line-height:28px;font-weight:600;color:#10261A;"
					>
						{#if question}
							{question}<span style="color:#2E9E47">|</span>
						{:else if voiceInput.status === 'recording'}
							<span style="color:#5F6F66">{aiCenterCopy.mic.recording}</span>
						{:else if voiceInput.status === 'requesting'}
							<span style="color:#5F6F66">{aiCenterCopy.mic.requesting}</span>
						{:else if transcribing}
							<span role="status" style="color:#5F6F66">{transcribingText}</span>
						{:else}
							<span style="color:#5F6F66">{screenCopy.promptIdle}</span>
						{/if}
					</p>
				{/if}
				{#if transcribing}
					<button type="button" class="ng-btn voice-cancel" onclick={voiceInput.cancel}>
						{screenCopy.cancelTranscribing}
					</button>
				{/if}
				{#if readAloud.error}
					<p style="margin:8px 0 0;font-size:13px;color:#B42318;">{readAloud.error}</p>
				{/if}
				{#if !online}
					<div style="margin-top:10px;">
						<InlineBanner
							tone="warn"
							title={aiCenterCopy.offline.title}
							description={aiCenterCopy.offline.description}
						/>
					</div>
				{/if}
			</section>

			<p class="voice-listen-hint">
				{#if typing}
					{screenCopy.hintTyping}
				{:else if recording}
					{screenCopy.hintRecording}
				{:else if transcribing}
					{screenCopy.hintTranscribing}
				{:else}
					{screenCopy.hintIdle}
				{/if}
			</p>

			{#if !recording && !transcribing && !typing && !question}
				<div class="voice-suggestions">
					{#each suggestions as suggestion (suggestion.value)}
						<button
							type="button"
							class="ng-btn"
							onclick={() => void sendText(suggestion.value, 'CHIP')}
							style="flex-shrink:0;border-radius:999px;border:1px solid #DCE8D4;background:#FFFFFF;padding:8px 14px;font-size:13px;font-weight:500;color:#3F7D3A;white-space:nowrap;"
						>
							{suggestion.label}
						</button>
					{/each}
				</div>
			{/if}

				</div>
			</div>

			<div class="voice-actions">
				<button
					type="button"
					class="ng-btn"
					aria-label={screenCopy.cancel}
					onclick={() => goBackTo(resolve(aiCenterRoutes.home))}
					style="display:flex;flex-direction:column;align-items:center;gap:8px;font-size:15px;color:#10261A;background:transparent;border:0;padding:0;"
				>
					<span class="voice-action-circle">
						<NgIcon name="x" size={24} stroke="#10261A" strokeWidth={2} />
					</span>
					{screenCopy.cancel}
				</button>
				<button
					type="button"
					class="ng-btn"
					aria-label={typing
						? screenCopy.sendQuestion
						: recording
							? screenCopy.stopAndSend
							: transcribing
								? screenCopy.transcribing
								: screenCopy.startSpeaking}
					disabled={transcribing}
					onclick={primaryAction}
					style="display:flex;flex-direction:column;align-items:center;gap:8px;font-size:15px;font-weight:600;color:#1B7A34;background:transparent;border:0;padding:0;"
				>
					<span class="voice-action-circle voice-action-circle--primary">
						<svg
							aria-hidden="true"
							width="30"
							height="30"
							viewBox="0 0 24 24"
							fill="none"
							stroke="#FFFFFF"
							stroke-width="2.2"
							stroke-linecap="round"
							stroke-linejoin="round"
						>
							<path d="M5 12h14 M13 6l6 6-6 6" />
						</svg>
					</span>
					{screenCopy.send}
				</button>
				<button
					type="button"
					class="ng-btn"
					aria-label={screenCopy.typingLabel}
					aria-pressed={typing}
					onclick={typing ? () => (typing = false) : startTyping}
					style="display:flex;flex-direction:column;align-items:center;gap:8px;font-size:15px;color:#10261A;background:transparent;border:0;padding:0;"
				>
					<span class="voice-action-circle">
						<NgIcon name="keyboard" size={24} stroke="#10261A" strokeWidth={1.8} />
					</span>
					{screenCopy.type}
				</button>
			</div>
		</div>
	{:else}
		<div style="display:flex;flex-direction:column;height:100%;min-height:0;box-sizing:border-box;">
			<div
				style="flex:0 0 auto;padding:max(clamp(16px, 5dvh, 48px), env(safe-area-inset-top, 0px)) 14px 10px;display:flex;justify-content:space-between;align-items:center;gap:6px;z-index:6;box-sizing:border-box;"
			>
				<button
					type="button"
					class="ng-btn"
					onclick={() => void goto(resolve(aiCenterRoutes.home))}
					style="height:42px;padding:0 14px 0 10px;border-radius:999px;background:#FFFFFF;box-shadow:0 1px 3px rgba(16,38,26,0.08);color:#10261A;font-size:15px;font-weight:500;display:flex;align-items:center;gap:6px;border:0;"
				>
					<NgIcon name="home" size={18} stroke="#1B7A34" strokeWidth={1.9} />
					{screenCopy.home}
				</button>
				<div style="display:flex;align-items:center;gap:6px;">
					<button
						type="button"
						class="ng-btn"
						aria-label={screenCopy.historyAria}
						onclick={openHistory}
						style="width:38px;height:38px;border-radius:999px;background:#FFFFFF;box-shadow:0 1px 3px rgba(16,38,26,0.08);display:flex;align-items:center;justify-content:center;border:0;padding:0;"
					>
						<NgIcon name="clock" size={18} stroke="#33432F" strokeWidth={2} />
					</button>
					<button
						type="button"
						class="ng-btn"
						aria-label={screenCopy.newConversationAria}
						onclick={startNewConversation}
						style="width:38px;height:38px;border-radius:999px;background:#FFFFFF;box-shadow:0 1px 3px rgba(16,38,26,0.08);display:flex;align-items:center;justify-content:center;border:0;padding:0;"
					>
						<NgIcon name="edit" size={18} stroke="#33432F" strokeWidth={2} />
					</button>
				</div>
				<button
					type="button"
					class="ng-btn"
					onclick={() => void goto(resolve(aiCenterRoutes.farm))}
					style="height:42px;padding:0 10px 0 14px;border-radius:999px;background:#FFFFFF;box-shadow:0 1px 3px rgba(16,38,26,0.08);color:#10261A;font-size:15px;font-weight:500;display:flex;align-items:center;gap:4px;border:0;"
				>
					{screenCopy.profile}
					<NgIcon name="chevron-right" size={16} stroke="#1B7A34" strokeWidth={2} />
				</button>
			</div>

			<main
				bind:this={scrollEl}
				style="flex:1;min-height:0;overflow-y:auto;scrollbar-width:none;padding:12px 16px 20px;box-sizing:border-box;display:flex;flex-direction:column;gap:12px;"
			>
				{#if !online}
					<InlineBanner
						tone="warn"
						title={aiCenterCopy.offline.title}
						description={aiCenterCopy.offline.description}
					/>
				{/if}
				{#if controller.turns.length === 0 && !controller.sending && !controller.error}
					<div
						style="padding:16px;background:#FFFFFF;border-radius:22px;box-shadow:0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07);font-size:15px;color:#5F6F66;"
					>
						{aiCenterCopy.emptyDescription}
					</div>
				{/if}
				{#each controller.turns as turn (turn.id)}
					{#if turn.role === 'user'}
						{@render userBubble(turn.text, turn.modality)}
						{@render understandingNote(turn)}
					{:else if turn.diagnosis}
						<DiagnosisPhotoBubble {turn} />
						<DiagnosisTurnCard
							turn={turn}
							onRetake={openPhotoSheet}
							onOpenCase={openCaseDetail}
							onRetry={(turnId) => void controller.retryDiagnosis(turnId)}
							onDiscard={(turnId) => void controller.discardQueuedDiagnosis(turnId)}
						/>
						{@render listenButton(turn)}
					{:else if turn.kind === 'ANSWER' && turn.answer}
						{@render readAnswerCard(turn)}
						{#if readAloud.speaking(turn.id)}
							<div style="align-self:center;">
								<span
									style="height:40px;padding:0 6px 0 14px;border-radius:999px;background:#FFFFFF;box-shadow:0 4px 14px rgba(16,38,26,0.12);display:inline-flex;align-items:center;gap:10px;font-size:14px;font-weight:500;color:#10261A;"
								>
									<span
										style="display:flex;align-items:center;gap:2px;"
										aria-hidden="true"
									>
										{#each [[6, 0], [12, 80], [16, 160], [9, 240], [14, 320], [7, 400]] as [height, delay], index (index)}
											<span
												class="animate-voice-wave"
												style={`display:block;width:3px;height:${height}px;border-radius:2px;background:#2E9E47;animation-delay:${delay}ms;`}
											></span>
										{/each}
									</span>
									{screenCopy.aiReading}
									<button
										type="button"
										class="ng-btn"
										aria-label={screenCopy.pause}
										onclick={() => toggleAnswerRead(turn)}
										style="width:30px;height:30px;border-radius:999px;background:#E4F5E8;display:flex;align-items:center;justify-content:center;border:0;padding:0;"
									>
										<NgIcon name="pause" size={14} stroke="#1B7A34" strokeWidth={2.6} />
									</button>
								</span>
							</div>
						{/if}
						<AiAnswerCard
							data={turn.answer}
							speaking={readAloud.speaking(turn.id)}
							partial={turn.partial}
							variant="voice"
							onReadAloud={() => toggleAnswerRead(turn)}
							onFeedback={turn.answerId
								? (value) => submitFeedback(turn, value)
								: undefined}
						/>
						{#if readAloud.error && turn.id === controller.turns.at(-1)?.id}
							<p role="status" style="margin:0;font-size:14px;color:#B42318;">{readAloud.error}</p>
						{/if}
						{#if !turn.partial}
						<div style="display:flex;gap:10px;">
							<button
								type="button"
								class="ng-btn"
								aria-label={readAloud.speaking(turn.id)
									? screenCopy.answerStop
									: screenCopy.answerReplay}
								aria-pressed={readAloud.speaking(turn.id)}
								onclick={() => toggleAnswerRead(turn)}
								style="flex:1;height:48px;border-radius:999px;background:#FFFFFF;color:#10261A;border:1px solid #DCE6DF;font-size:17px;display:flex;align-items:center;justify-content:center;gap:8px;box-sizing:border-box;"
							>
								<NgIcon name="play" size={20} stroke="#1B7A34" strokeWidth={2} />
								{screenCopy.answerReply}
							</button>
							<button
								type="button"
								class="ng-btn"
								onclick={() => void goto(resolve(aiCenterRoutes.farm))}
								style="flex:1;height:48px;border-radius:999px;background:#1E8B3C;color:#FFFFFF;font-weight:500;box-shadow:0 4px 12px rgba(30,139,60,0.28);font-size:17px;display:flex;align-items:center;justify-content:center;gap:8px;border:0;box-sizing:border-box;"
							>
								<NgIcon name="save" size={20} stroke="#FFFFFF" strokeWidth={2} />
								{screenCopy.saveToProfile}
							</button>
						</div>
						{/if}
					{:else if turn.kind === 'CLARIFY'}
						{@render readAnswerCard(turn)}
						{#if turn.answer && (!turn.readAnswer || turn.answer.conclusion !== turn.readAnswer.conclusion)}
							<AiAnswerCard
								data={turn.answer}
								speaking={readAloud.speaking(turn.id)}
								variant="voice"
								onReadAloud={() => toggleAnswerRead(turn)}
							/>
						{/if}
						<article
							style="display:flex;flex-direction:column;gap:12px;border-radius:22px;background:#FFFFFF;padding:16px;box-shadow:0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07);"
						>
							<div style="display:flex;align-items:flex-start;gap:10px;">
								<span
									style="display:flex;width:32px;height:32px;flex-shrink:0;align-items:center;justify-content:center;border-radius:10px;background:#FFFFFF;box-shadow:inset 0 0 0 1.5px #D6EEDC;color:#1B7A34;"
								>
									<NgIcon name="sparkle" size={17} stroke="#1B7A34" strokeWidth={1.8} />
								</span>
								<div style="display:flex;min-width:0;flex:1;flex-direction:column;gap:4px;">
									<span style="font-size:13px;font-weight:600;color:#4A5C47;">
										{aiCenterCopy.clarify.title}
									</span>
									<p
										style="margin:0;font-size:17px;line-height:24px;font-weight:600;color:#10261A;"
									>
										{turn.clarification?.question ?? turn.text}
									</p>
								</div>
							</div>
							{#if turn.clarification?.options.length}
								<span style="font-size:13px;color:#4A5C47;">
									{aiCenterCopy.clarify.hint}
								</span>
								<OptionChipGroup
									options={clarifyChoices(turn)}
									disabled={controller.sending}
									maxCandidates={turn.clarification.options.length}
									onchange={(value) => chooseClarify(turn, value)}
								/>
							{/if}
							{#if turn.captureSessionId && !turn.clarification?.options.some((option) => option.value === 'defer')}
								<button
									type="button"
									class="ng-btn"
									disabled={controller.sending}
									onclick={() => deferClarify(turn)}
									style="align-self:flex-start;min-height:44px;border-radius:999px;border:1px dashed #DCE6DF;background:#FFFFFF;padding:0 16px;font-size:15px;color:#5F6F66;"
								>
									{screenCopy.defer}
								</button>
							{/if}
							{@render listenButton(turn)}
						</article>
					{:else if turn.kind === 'PROPOSAL'}
						{@render readAnswerCard(turn)}
						{#if turn.answer?.conclusion && !(turn.captureSessionId && isCurrentProposal(turn))}
							<p style="margin:0;padding:0 4px;font-size:15px;color:#10261A;">
								{turn.answer.conclusion}
							</p>
						{/if}
						{#if turn.captureSessionId && isCurrentProposal(turn)}
							<ProposalCard
								captureSessionId={turn.captureSessionId}
								answerText={turn.text}
								revision={proposalRevision(turn)}
								{client}
								onConfirmed={() => {
									if (readAloud.speaking(turn.id)) readAloud.stop();
									controller.clearCaptureSession();
									void refreshHousehold().catch(() => {});
								}}
								onAsk={(text) => void sendText(text)}
								readAloudSpeaking={readAloud.speaking(turn.id)}
								{readAloudSupported}
								readAloudError={readAloud.error}
								onReadAloud={(speech) => toggleProposalRead(turn, speech)}
								onAnnounce={(speech) => announce(turn.id, speech)}
							/>
						{:else if !turn.captureSessionId}
							<InlineBanner
								tone="warn"
								title={aiCenterCopy.proposal.unsaved}
								description={turn.text || aiCenterCopy.proposal.unsavedHint}
							/>
						{/if}
					{:else if turn.kind === 'BLOCKED'}
						{@render readAnswerCard(turn)}
						<article
							style="display:flex;flex-direction:column;gap:8px;border-radius:22px;background:#FFFFFF;padding:16px;box-shadow:0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07);"
						>
							<InlineBanner
								tone="danger"
								title={aiCenterCopy.blocked.title}
								description={blockedDescription(turn)}
							/>
							{#if turn.blockedReason}
								<p style="margin:0;font-size:13px;color:#5F6F66;">
									{blockedReasonLabel(turn.blockedReason) ??
										aiCenterCopy.blocked.reasonCode(turn.blockedReason)}
								</p>
							{/if}
							{@render listenButton(turn)}
						</article>
					{:else}
						<p style="margin:0;padding:0 4px;font-size:15px;color:#10261A;">{turn.text}</p>
						{@render listenButton(turn)}
					{/if}
				{/each}

				{#if controller.sending && !controller.turns.at(-1)?.partial}
					<div
						style="display:flex;align-items:center;gap:12px;border-radius:22px;background:#FFFFFF;padding:16px;box-shadow:0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07);"
						role="status"
						aria-live="polite"
					>
						<VoiceWaveform animated compact />
						<span style="font-size:15px;color:#5F6F66;">{aiCenterCopy.processing}</span>
					</div>
				{/if}
				{#each waiting as item, index (index)}
					{@render userBubble(item.text, item.modality)}
				{/each}
				{#if transcribing}
					<div data-user-turn class="voice-pending-bubble" aria-hidden="true">
						<span style="display:flex;align-items:center;gap:4px;font-size:12px;opacity:0.85;">
							<NgIcon name="mic" size={13} stroke="#FFFFFF" strokeWidth={2} />
							{screenCopy.userVoice}
						</span>
						<span class="voice-dots"><span></span><span></span><span></span></span>
					</div>
				{/if}
			</main>

			<footer
				style="position:relative;flex:0 0 auto;z-index:5;padding:10px 14px max(28px, calc(env(safe-area-inset-bottom, 0px) + 12px));background:#FFFFFF;box-shadow:0 -1px 0 #EEF3EF;display:flex;align-items:center;gap:8px;box-sizing:border-box;"
			>
				{#if voiceInput.status !== 'idle'}
					<div
						class="voice-status"
						class:voice-status--listening={voiceInput.status === 'recording'}
					>
						{#if transcribing}
							<span class="voice-spinner voice-spinner--green" aria-hidden="true"></span>
						{:else}
							<VoiceWaveform animated={voiceInput.status === 'recording'} compact />
						{/if}
						<span role="status" aria-live="polite" style="flex:1;min-width:0;">
							{voiceInput.status === 'recording'
								? aiCenterCopy.mic.recording
								: transcribing
									? transcribingText
									: aiCenterCopy.mic.requesting}
							{#if voiceInput.status === 'recording'}
								<span class="voice-status-hint">{question || screenCopy.followUpStopHint}</span>
							{/if}
						</span>
						{#if voiceInput.status === 'recording'}
							<span aria-hidden="true" style="font-variant-numeric:tabular-nums;">{listenTimeLabel}</span>
						{:else if transcribing}
							<button
								type="button"
								class="ng-btn voice-cancel"
								aria-label={screenCopy.cancelTranscribing}
								onclick={voiceInput.cancel}
							>
								{screenCopy.cancel}
							</button>
						{/if}
					</div>
				{/if}
				<form onsubmit={submitFollowUp} style="margin:0;display:flex;flex:1;align-items:center;gap:8px;">
					<button
						type="button"
						class="ng-btn"
						aria-label={screenCopy.photoAria}
						disabled={controller.scanningPhoto}
						onclick={openPhotoSheet}
						style="width:48px;height:48px;flex-shrink:0;border-radius:999px;background:#FFFFFF;box-shadow:inset 0 0 0 1.5px #DCEBE0;display:flex;align-items:center;justify-content:center;border:0;padding:0;"
					>
						<NgIcon name="scan-corners" size={22} stroke="#1B7A34" strokeWidth={1.8} />
					</button>
					<div
						style="flex:1;min-width:0;height:48px;border-radius:999px;background:#F6F9F7;display:flex;align-items:center;padding:0 16px;box-sizing:border-box;"
					>
						<BasicInput
							bind:value={followUp}
							data-follow-up-input
							aria-label={screenCopy.followUpAria}
							placeholder={screenCopy.followUpPlaceholder}
							style="font-size:15px;"
						/>
					</div>
					<button
						type="submit"
						class="ng-btn"
						aria-label={followUp.trim()
							? screenCopy.sendQuestion
							: recording
								? screenCopy.stopAndSend
								: transcribing
									? screenCopy.transcribing
									: screenCopy.followUpVoiceAria}
						disabled={transcribing && !followUp.trim()}
						style="position:relative;width:54px;height:54px;flex-shrink:0;border-radius:999px;background:#1E8B3C;box-shadow:0 4px 12px rgba(30,139,60,0.3);display:flex;align-items:center;justify-content:center;border:0;padding:0;"
					>
						{#if followUp.trim()}
							<NgIcon name="chevron-right" size={24} stroke="#FFFFFF" strokeWidth={2.2} />
						{:else if recording}
							<span class="voice-mic-ring animate-pulse-ring" aria-hidden="true"></span>
							<span class="voice-mic-stop" aria-hidden="true"></span>
						{:else if transcribing}
							<span class="voice-spinner" aria-hidden="true"></span>
						{:else}
							<NgIcon name="mic" size={24} stroke="#FFFFFF" strokeWidth={2} />
						{/if}
					</button>
				</form>
			</footer>
		</div>
	{/if}
</div>

<Toast
	bind:open={toastOpen}
	message={toastMessage}
	tone={toastTone}
	actionLabel={toastAction.label}
	onAction={toastAction.run}
/>

<BottomSheet
	bind:open={historyOpen}
	title={aiCenterCopy.history.title}
	description={aiCenterCopy.history.subtitle}
>
	<div class="mt-1 flex flex-col gap-3 overflow-y-auto">
		{#if controller.historyError}
			<InlineBanner
				tone="danger"
				title={aiCenterCopy.history.loadError}
				description={controller.historyError}
				actionLabel={aiCenterCopy.retry}
				onAction={() => void controller.loadHistory()}
			/>
		{/if}
		{#if failedConversationId && controller.conversationError}
			<InlineBanner
				tone="danger"
				title={aiCenterCopy.history.detailError}
				description={controller.conversationError}
				actionLabel={aiCenterCopy.retry}
				onAction={() => {
					if (failedConversationId) void selectConversation({ id: failedConversationId });
				}}
			/>
		{/if}
		{#if controller.conversationLoading || openingId}
			<div class="flex flex-col gap-2" aria-busy="true">
				<span class="text-13 text-[rgb(74,92,71)]" role="status">
					{aiCenterCopy.history.loading}
				</span>
			</div>
		{/if}
		<ChatHistoryList
			items={historyItems}
			loading={controller.historyLoading}
			searchable
			emptyTitle={aiCenterCopy.history.emptyTitle}
			emptyDescription={aiCenterCopy.history.emptyDescription}
			onselect={(item) => void selectConversation(item)}
		/>
	</div>
</BottomSheet>

<BottomSheet
	bind:open={photoOpen}
	title={photoSheetCopy.title}
	description={photoSheetCopy.description}
>
	<div class="mt-1 flex flex-col gap-3 overflow-y-auto">
		{#if photoFile}
			<img
				src={photoPreviewUrl}
				alt={photoDomain ? photoDomainCopy.previewAlt : photoCopy.previewAlt}
				class="h-44 w-full rounded-thumb-lg object-cover"
			/>
			<div class="flex flex-wrap gap-2">
				<Button variant="primary" size="l" full onclick={() => void submitPhoto()}>
					{photoCopy.usePhoto}
				</Button>
				<Button variant="tonal-green" size="m" onclick={clearSelectedPhoto}>
					{photoCopy.otherPhoto}
				</Button>
			</div>
		{:else}
			<div class="flex flex-col gap-2">
				<Button variant="primary" size="l" full onclick={() => void choosePhotoSource('camera')}>
					{photoCopy.captureButton}
				</Button>
				<Button variant="tonal-green" size="l" full onclick={() => void choosePhotoSource('gallery')}>
					{photoCopy.galleryButton}
				</Button>
			</div>
		{/if}
	</div>
</BottomSheet>

<style>
	.voice-status {
		position: absolute;
		left: 14px;
		right: 14px;
		bottom: 100%;
		margin-bottom: 8px;
		display: flex;
		align-items: center;
		gap: 12px;
		border-radius: 22px;
		background: #ffffff;
		padding: 10px 16px;
		font-size: 15px;
		line-height: 20px;
		font-weight: 600;
		color: #10261a;
		box-shadow: 0 4px 16px rgba(16, 38, 26, 0.16);
	}

	.voice-status--listening {
		background: #e4f5e8;
		color: #1b7a34;
	}

	.voice-status-hint {
		display: block;
		font-size: 13px;
		line-height: 18px;
		font-weight: 400;
		color: #33432f;
	}

	.voice-mic-ring {
		position: absolute;
		inset: 0;
		border-radius: 999px;
		background: #1e8b3c;
		pointer-events: none;
	}

	.voice-mic-stop {
		position: relative;
		width: 18px;
		height: 18px;
		border-radius: 4px;
		background: #ffffff;
	}

	.voice-spinner {
		width: 24px;
		height: 24px;
		flex-shrink: 0;
		box-sizing: border-box;
		border-radius: 999px;
		border: 3px solid rgba(255, 255, 255, 0.35);
		border-top-color: #ffffff;
		animation: voice-spin 0.8s linear infinite;
	}

	.voice-spinner--large {
		width: 52px;
		height: 52px;
		border-width: 5px;
	}

	.voice-spinner--green {
		border-color: #dcebe0;
		border-top-color: #1e8b3c;
	}

	.voice-pending-bubble {
		align-self: flex-end;
		padding: 10px 15px 12px;
		border-radius: 20px 20px 6px 20px;
		background: #1e8b3c;
		color: #ffffff;
		box-sizing: border-box;
	}

	.voice-dots {
		display: flex;
		align-items: center;
		gap: 6px;
		height: 24px;
	}

	.voice-dots > span {
		width: 8px;
		height: 8px;
		border-radius: 999px;
		background: #ffffff;
		animation: voice-dot 1.2s ease-in-out infinite;
	}

	.voice-dots > span:nth-child(2) {
		animation-delay: 0.2s;
	}

	.voice-dots > span:nth-child(3) {
		animation-delay: 0.4s;
	}

	.voice-cancel {
		min-height: 44px;
		border: 0;
		background: transparent;
		padding: 0 8px;
		font-size: 15px;
		font-weight: 600;
		color: #1b7a34;
	}

	@keyframes voice-spin {
		to {
			transform: rotate(360deg);
		}
	}

	@keyframes voice-dot {
		0%,
		60%,
		100% {
			opacity: 0.4;
			transform: translateY(0);
		}
		30% {
			opacity: 1;
			transform: translateY(-4px);
		}
	}

	.voice-listen-shell {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
		box-sizing: border-box;
		padding: max(clamp(16px, 5dvh, 48px), env(safe-area-inset-top, 0px)) 0
			max(8px, calc(env(safe-area-inset-bottom, 0px) + 4px));
	}

	.voice-top-row {
		position: relative;
		flex: 0 0 auto;
		height: 48px;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0 12px;
		box-sizing: border-box;
	}

	.voice-center {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		width: 100%;
		box-sizing: border-box;
		overflow-y: auto;
		overflow-x: hidden;
		padding: 0 20px;
	}

	.voice-center-inner {
		margin: auto 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: clamp(6px, 1.4dvh, 14px);
		width: 100%;
	}

	.voice-hero {
		width: clamp(130px, 31dvh, 260px);
		aspect-ratio: 1;
		flex: 0 0 auto;
		border-radius: 999px;
		background: rgba(46, 158, 71, 0.07);
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.voice-hero-inner {
		width: 73%;
		aspect-ratio: 1;
		border-radius: 999px;
		background: rgba(46, 158, 71, 0.12);
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.voice-hero-button {
		width: 49.2%;
		aspect-ratio: 1;
		border-radius: 999px;
		background: #1e8b3c;
		box-shadow: 0 12px 30px rgba(30, 139, 60, 0.35);
		display: flex;
		align-items: center;
		justify-content: center;
		border: 0;
		padding: 0;
	}

	.voice-wave {
		display: flex;
		justify-content: center;
		align-items: center;
		gap: 5px;
		height: 40px;
		flex: 0 0 auto;
	}

	.voice-listen-card {
		width: 100%;
		flex: 0 0 auto;
		padding: 16px 18px;
		background: #ffffff;
		border-radius: 22px;
		box-shadow:
			0 1px 2px rgba(16, 38, 26, 0.05),
			0 6px 18px rgba(16, 38, 26, 0.07);
		box-sizing: border-box;
	}

	.voice-listen-hint {
		margin: 0;
		text-align: center;
		font-size: 15px;
		color: #3f5560;
		flex: 0 0 auto;
	}

	.voice-suggestions {
		display: flex;
		gap: 8px;
		overflow-x: auto;
		padding: 0 0 4px;
		box-sizing: border-box;
		width: 100%;
		flex: 0 0 auto;
	}

	.voice-actions {
		flex: 0 0 auto;
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		justify-items: center;
		align-items: start;
		padding-top: 4px;
	}

	.voice-action-circle {
		width: 60px;
		height: 60px;
		border-radius: 999px;
		background: #ffffff;
		box-shadow: 0 2px 8px rgba(16, 38, 26, 0.08);
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.voice-action-circle--primary {
		width: 76px;
		height: 76px;
		margin-top: -8px;
		background: #1e8b3c;
		box-shadow: 0 6px 16px rgba(30, 139, 60, 0.35);
	}

	@media (max-height: 700px) {
		.voice-center-inner {
			gap: 6px;
		}

		.voice-hero {
			width: clamp(120px, 27dvh, 210px);
		}

		.voice-wave {
			height: 32px;
		}

		.voice-listen-card {
			padding: 12px 14px;
		}

		.voice-action-circle {
			width: 54px;
			height: 54px;
		}

		.voice-action-circle--primary {
			width: 68px;
			height: 68px;
			margin-top: -6px;
		}
	}

	@media (max-height: 600px) {
		.voice-listen-shell {
			padding-top: max(clamp(12px, 3dvh, 24px), env(safe-area-inset-top, 0px));
		}

		.voice-center-inner {
			gap: 4px;
		}

		.voice-hero {
			width: clamp(104px, 24dvh, 170px);
		}

		.voice-wave {
			height: 24px;
		}

		.voice-listen-card {
			padding: 10px 12px;
		}

		.voice-listen-card p {
			margin-top: 2px;
			font-size: 18px;
			line-height: 24px;
		}
	}
</style>
