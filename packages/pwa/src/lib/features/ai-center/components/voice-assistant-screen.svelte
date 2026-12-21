<script lang="ts">
	import { onDestroy, onMount, untrack } from 'svelte';
	import { BasicInput, BottomSheet, Button, Icon, InlineBanner, Logo, NgIcon, SelectCombobox, Toast } from '#lib/components';
	import { AiAnswerCard, type AiAnswerData, answerSpeechText, ChatHistoryList, createReadAloud } from '#lib/features/assistant';
	import { refreshHousehold } from '#lib/features/auth';
	import { OptionChipGroup } from '#lib/features/capture';
	import {
		diagnosisCopy,
		diagnosisDomainCopy,
		pickCapturedImageFile,
		pickImageFile,
		previewUrlForBlob,
		revokePreviewUrl,
	} from '#lib/features/diagnosis';
	import { VoiceWaveform } from '#lib/features/voice';
	import { type ApiClient, api } from '#lib/kernel/api';
	import { goBack, goBackTo } from '#lib/kernel/navigation/app-navigation';
	import { isNavigatorOnline } from '#lib/offline';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { aiCenterCopy, aiCenterRoutes } from '../ai-center-constants';
	import { createAiCenterController } from '../ai-center-controller.svelte';
	import { answerRevealTotal, visibleAnswerData } from '../answer-reveal';
	import {
		type AssistantTurn,
		blockedDescription,
		blockedReasonLabel,
		historyItemFromConversation,
	} from '../assistant-conversation';
	import { initialQuestionFromSearch } from '../initial-question';
	import { createVoiceInput } from '../voice-input.svelte';
	import DiagnosisTurnCard from './DiagnosisTurnCard.svelte';
	import ProposalCard from './ProposalCard.svelte';

	interface Props {
		client?: ApiClient;
	}

	let { client }: Props = $props();
	const apiClient = untrack(() => client ?? api);
	const controller = createAiCenterController(apiClient, {
		loadOutbox: async () => (await import('#lib/offline')).appOutbox,
	});
	const readAloud = createReadAloud(() => apiClient);
	const greetingId = 'greeting';
	let preferBrowserSpeech = $state(false);
	let answerReveal = $state<{ turnId: string; total: number; visible: number } | null>(null);
	let revealWaitTimer: ReturnType<typeof setTimeout> | null = null;
	let revealTypeTimer: ReturnType<typeof setTimeout> | null = null;
	const voiceInput = createVoiceInput({
		transcribe: (blob) => apiClient.transcribeAudio(blob),
		onInterim: (transcript) => {
			question = transcript;
		},
		preferBrowserSpeech: () => preferBrowserSpeech,
		onTranscript: (transcript) => {
			question = transcript;
			return sendText(transcript, 'VOICE');
		},
	});

	let stage = $state<'listening' | 'answer'>('listening');
	let question = $state('');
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
	let photoUnitId = $state('');
	let photoUnits = $state<Array<{ value: string; label: string }>>([]);
	let photoUnitsLoading = $state(false);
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

	$effect(() => {
		const micError = voiceInput.error;
		const answerError = controller.error;
		if (micError) {
			toastMessage = `${aiCenterCopy.mic.errorTitle}: ${micError}`;
			toastTone = 'warn';
			toastAction = {};
			toastOpen = true;
			return;
		}
		if (answerError) {
			toastMessage = `${aiCenterCopy.errorTitle}: ${answerError}`;
			toastTone = 'danger';
			toastAction = { label: aiCenterCopy.retry, run: () => void controller.retryLast() };
			toastOpen = true;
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
		void answerReveal?.visible;
		if (scrollEl) scrollEl.scrollTop = scrollEl.scrollHeight;
	});

	$effect(() => {
		const reveal = answerReveal;
		if (!reveal || reveal.visible >= reveal.total) return;
		const active = readAloud.activeId === reveal.turnId;
		const status = readAloud.status;
		const progress = readAloud.progress;
		if (active && status === 'playing') {
			if (progress > 0) {
				if (revealWaitTimer) {
					clearTimeout(revealWaitTimer);
					revealWaitTimer = null;
				}
				const target = Math.min(reveal.total, Math.ceil(reveal.total * progress));
				if (target > reveal.visible) answerReveal = { ...reveal, visible: target };
				return;
			}
			if (!revealWaitTimer && !revealTypeTimer) {
				revealWaitTimer = setTimeout(() => {
					revealWaitTimer = null;
					const current = answerReveal;
					if (
						current &&
						current.turnId === reveal.turnId &&
						current.visible < current.total &&
						readAloud.activeId === reveal.turnId &&
						readAloud.status === 'playing' &&
						readAloud.progress === 0
					) {
						revealRemainingAnimated(reveal.turnId);
					}
				}, 800);
			}
			return;
		}
		if (!active && status === 'idle') {
			if (readAloud.error) {
				if (revealWaitTimer) {
					clearTimeout(revealWaitTimer);
					revealWaitTimer = null;
				}
				revealRemainingAnimated(reveal.turnId);
			} else if (reveal.visible < reveal.total) {
				clearRevealTimers();
				answerReveal = { ...reveal, visible: reveal.total };
			}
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
			void readAloud.say(greetingId, aiCenterCopy.greetingSpeech);
		}
	});

	onDestroy(() => {
		window.removeEventListener('online', handleOnline);
		window.removeEventListener('offline', handleOffline);
		stopAnswerReveal();
		readAloud.stop();
		voiceInput.cancel();
		revokePreviewUrl(photoPreviewUrl);
		controller.dispose();
	});

	function readGreeting(): void {
		void readAloud.toggle(greetingId, aiCenterCopy.greetingSpeech);
	}

	function clearRevealTimers(): void {
		if (revealWaitTimer) {
			clearTimeout(revealWaitTimer);
			revealWaitTimer = null;
		}
		if (revealTypeTimer) {
			clearTimeout(revealTypeTimer);
			revealTypeTimer = null;
		}
	}

	function stopAnswerReveal(): void {
		clearRevealTimers();
		answerReveal = null;
	}

	function revealRemainingAnimated(turnId: string): void {
		if (revealTypeTimer) return;
		const step = (): void => {
			revealTypeTimer = null;
			const current = answerReveal;
			if (!current || current.turnId !== turnId || current.visible >= current.total) return;
			const increment = Math.max(1, Math.ceil(current.total / 60));
			const nextVisible = Math.min(current.total, current.visible + increment);
			answerReveal = { ...current, visible: nextVisible };
			if (nextVisible < current.total) revealTypeTimer = setTimeout(step, 24);
		};
		step();
	}

	function startAnswerNarration(turn: AssistantTurn | null): void {
		stopAnswerReveal();
		if (turn?.kind !== 'ANSWER' || !turn.answer) return;
		const speech = answerSpeechText(turn.answer);
		if (!speech.trim()) return;
		const total = answerRevealTotal(turn.answer);
		if (total > 0) answerReveal = { turnId: turn.id, total, visible: 0 };
		void readAloud.say(turn.id, speech);
	}

	function answerCardData(turn: AssistantTurn): AiAnswerData | undefined {
		if (!turn.answer) return undefined;
		const reveal = answerReveal;
		if (!reveal || reveal.turnId !== turn.id) return turn.answer;
		return visibleAnswerData(turn.answer, reveal.visible);
	}

	function toggleAnswerRead(turn: AssistantTurn): void {
		if (!turn.answer) return;
		const reveal = answerReveal;
		if (reveal && reveal.turnId === turn.id && reveal.visible < reveal.total) {
			clearRevealTimers();
			answerReveal = { ...reveal, visible: reveal.total };
		}
		void readAloud.toggle(turn.id, answerSpeechText(turn.answer));
	}

	async function sendText(
		value: string,
		modality: 'TEXT' | 'VOICE' | 'CHIP' = 'TEXT',
	): Promise<void> {
		const text = value.trim();
		if (!text || controller.sending) return;
		question = '';
		draft = '';
		typing = false;
		voiceInput.clearError();
		readAloud.stop();
		stopAnswerReveal();
		stage = 'answer';
		const turn = await controller.sendMessage(text, modality);
		startAnswerNarration(turn);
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
		stopAnswerReveal();
		readAloud.stop();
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
		void controller.chooseClarification(option ?? { value: selected, label: selected });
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
		stopAnswerReveal();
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

	const photoCopy = aiCenterCopy.diagnosis;

	function resetPhotoDraft(): void {
		revokePreviewUrl(photoPreviewUrl);
		photoPreviewUrl = '';
		photoFile = null;
		photoFilename = '';
		photoUnitId = '';
	}

	function openPhotoSheet(): void {
		resetPhotoDraft();
		photoOpen = true;
		void loadPhotoUnits();
	}

	async function loadPhotoUnits(): Promise<void> {
		photoUnitsLoading = true;
		try {
			const profile = await apiClient.getFarmProfile();
			photoUnits = profile.sites.flatMap((site) =>
				(site.units ?? [])
					.filter((unit) => !photoDomain || unit.domain === photoDomain)
					.map((unit) => ({
						value: unit.id,
						label: site.name ? `${unit.speciesLabel} · ${site.name}` : unit.speciesLabel,
					})),
			);
		} catch {
			photoUnits = [];
		} finally {
			photoUnitsLoading = false;
		}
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
		const unitId = photoUnitId || undefined;
		const filename = photoFilename || diagnosisCopy.camera.photoFilename;
		photoOpen = false;
		resetPhotoDraft();
		stage = 'answer';
		await controller.scanPhoto({
			file,
			filename,
			...(unitId ? { unitId } : {}),
			...(photoDomain ? { domain: photoDomain } : {}),
		});
	}

	function openCaseDetail(caseId: string): void {
		if (!caseId) return;
		void goto(`${resolve(aiCenterRoutes.diagnosis)}?case=${encodeURIComponent(caseId)}`);
	}
</script>

<svelte:head>
	<title>NomoGreen AI - Trợ lý AI</title>
	<meta name="description" content={aiCenterCopy.metaDescription} />
</svelte:head>

<div
	class="ng-frame ng-frame--flow ng-frame--fixed"
	style="background:linear-gradient(rgb(244,248,241) 0%,rgb(230,240,226) 100%);"
>
	{#if stage === 'listening'}
		<div class="relative flex min-h-0 flex-1 flex-col px-4 pt-12 pb-6">
			<button
				type="button"
				class="ng-btn"
				aria-label="Quay lại"
				onclick={() => goBack(resolve(aiCenterRoutes.home))}
				style="position:absolute;left:16px;top:52px;width:44px;height:44px;border-radius:50%;background:rgb(255,255,255);box-shadow:rgba(30,60,30,0.08) 0 2px 8px;display:flex;align-items:center;justify-content:center;"
			>
				<NgIcon name="chevron-left" size={22} stroke="#33432F" strokeWidth={2.2} />
			</button>

			<div class="flex min-h-0 flex-1 flex-col overflow-y-auto pb-2">
			<div class="flex justify-center">
				<Logo width={150} />
			</div>

			<div
				class="mt-5 w-full rounded-[20px] border border-[rgb(227,236,223)] bg-white px-4 py-3 text-[rgb(31,42,31)] shadow-[rgba(30,60,30,0.06)_0_6px_20px]"
			>
				<div class="flex items-center justify-between gap-2">
					<div class="text-13 font-semibold text-[rgb(74,92,71)]">
						{aiCenterCopy.greetingTitle}
					</div>
					<button
						type="button"
						class="flex size-9 shrink-0 items-center justify-center rounded-pill border border-mint-200 bg-mint-50 text-green-700 active:bg-mint-100"
						aria-label={readAloud.speaking(greetingId) ? 'Dừng đọc lời chào' : 'Nghe lại lời chào'}
						aria-pressed={readAloud.speaking(greetingId)}
						title={readAloud.speaking(greetingId) ? 'Dừng đọc lời chào' : 'Nghe lại lời chào'}
						onclick={readGreeting}
					>
						<Icon name="loa" size={16} strokeWidth={1.85} />
					</button>
				</div>
				<p class="m-0 mt-0.5 text-15 leading-[1.45]">{aiCenterCopy.greeting}</p>
				{#if readAloud.error}
					<p class="m-0 mt-2 text-13 text-red-ink">{readAloud.error}</p>
				{/if}
			</div>

			<div
				class="relative mx-auto mt-5 flex size-[240px] shrink-0 items-center justify-center"
				aria-live="polite"
			>
				<div
					class="ng-ring absolute inset-0 rounded-full border-2 border-[rgba(125,178,116,0.4)]"
				></div>
				<div
					class="ng-ring absolute inset-0 rounded-full border-2 border-[rgba(125,178,116,0.4)]"
				></div>
				<div
					class="ng-ring absolute inset-0 rounded-full border-2 border-[rgba(125,178,116,0.4)]"
				></div>
				<button
					type="button"
					class="ng-btn relative z-10 flex size-[128px] items-center justify-center rounded-full"
					aria-label={typing
						? 'Gửi câu hỏi'
						: recording
							? 'Dừng và gửi'
							: voiceInput.status === 'transcribing'
								? 'Đang chuyển lời'
								: 'Bắt đầu nói'}
					disabled={voiceInput.status === 'transcribing'}
					onclick={primaryAction}
					style="background:radial-gradient(circle at 35% 30%,rgb(211,235,203),rgb(141,190,132));box-shadow:rgba(90,140,85,0.25) 0 16px 40px;"
				>
					{#if typing}
						<NgIcon name="chevron-right" size={42} stroke="#FFFFFF" strokeWidth={2.6} />
					{:else if recording}
						<span class="size-[26px] rounded-[8px] bg-[rgb(63,125,58)]"></span>
					{:else}
						<NgIcon name="mic" size={46} stroke="#FFFFFF" />
					{/if}
				</button>
			</div>

			<div class="mt-6 flex h-10 items-center justify-center">
				<VoiceWaveform animated={recording || voiceInput.status === 'transcribing'} compact />
			</div>

			<div
				class="mt-4 box-border rounded-[22px] border border-[rgb(227,236,223)] bg-white p-[18px] shadow-[rgba(30,60,30,0.06)_0_6px_20px]"
			>
				<div class="text-13 font-semibold text-[rgb(74,92,71)]">
					{typing ? 'Gõ câu hỏi' : 'Bạn đang nói'}
				</div>
				{#if typing}
					<div class="mt-2">
						<BasicInput
							bind:value={draft}
							aria-label="Câu hỏi cho trợ lý AI"
							placeholder="Nhập câu hỏi hoặc điều cần khai báo…"
							style="font-size:17px;line-height:1.4;"
						/>
					</div>
				{:else if question}
					<div class="mt-2 text-17 leading-[1.4]">{question}</div>
				{:else}
					<div class="mt-2 text-17 leading-[1.4] text-[rgb(74,92,71)]">
						{voiceInput.status === 'recording'
							? 'Đang nghe bạn nói…'
							: voiceInput.status === 'requesting'
								? 'Đang mở mic…'
								: voiceInput.status === 'transcribing'
									? 'Đang chuyển lời…'
									: 'Nói hoặc gõ câu hỏi để bắt đầu'}
					</div>
				{/if}
			</div>

			<div class="mt-3 text-center text-15 text-[rgb(74,92,71)]">
				{#if typing}
					Bấm nút giữa để gửi câu hỏi
				{:else if recording}
					Ngừng nói và bấm nút để gửi
				{:else}
					Ngừng nói 2 giây để AI trả lời
				{/if}
			</div>

			{#if !online}
				<div class="mt-3">
					<InlineBanner
						tone="warn"
						title={aiCenterCopy.offline.title}
						description={aiCenterCopy.offline.description}
					/>
				</div>
			{/if}
			</div>

			<div class="shrink-0 pt-3">
			<div class="mb-3 flex gap-2 overflow-x-auto pb-1">
				{#each suggestions as suggestion (suggestion.value)}
					<button
						type="button"
						class="ng-btn shrink-0 rounded-full border border-[rgb(220,232,212)] bg-white px-4 py-2 text-13 font-medium text-[rgb(63,125,58)]"
						onclick={() => void sendText(suggestion.value, 'CHIP')}
					>
						{suggestion.label}
					</button>
				{/each}
			</div>

			<div class="pt-2">
				<div
					style="display:flex;align-items:center;justify-content:space-around;padding:0 52px;box-sizing:border-box;"
				>
					<button
						type="button"
						class="ng-btn"
						aria-label="Huỷ"
						onclick={() => goBackTo(resolve(aiCenterRoutes.home))}
						style="width:56px;height:56px;border-radius:50%;background:#FFFFFF;box-shadow:0 2px 8px rgba(30,60,30,0.08);display:flex;align-items:center;justify-content:center;"
					>
						<NgIcon name="x" size={22} stroke="#33432F" strokeWidth={2.2} />
					</button>
					<button
						type="button"
						class="ng-btn"
						aria-label={typing ? 'Gửi câu hỏi' : recording ? 'Dừng và gửi' : 'Bắt đầu nói'}
						onclick={primaryAction}
						style="width:80px;height:80px;box-sizing:border-box;border-radius:50%;border:4px solid #A9D3A0;background:#FFFFFF;display:flex;align-items:center;justify-content:center;"
					>
						{#if typing}
							<NgIcon name="chevron-right" size={30} stroke="#3F7D3A" strokeWidth={2.4} />
						{:else if recording}
							<span style="width:26px;height:26px;border-radius:8px;background:#3F7D3A;"></span>
						{:else}
							<NgIcon name="mic" size={32} stroke="#3F7D3A" strokeWidth={2.2} />
						{/if}
					</button>
					<button
						type="button"
						class="ng-btn"
						aria-label="Gõ câu hỏi"
						aria-pressed={typing}
						onclick={typing ? () => (typing = false) : startTyping}
						style="width:56px;height:56px;border-radius:50%;background:#FFFFFF;box-shadow:0 2px 8px rgba(30,60,30,0.08);display:flex;align-items:center;justify-content:center;"
					>
						<NgIcon name="keyboard" size={24} stroke="#33432F" />
					</button>
				</div>
				<div
					style="margin-top:10px;display:flex;align-items:flex-start;justify-content:space-around;padding:0 36px;box-sizing:border-box;font-size:15px;font-weight:600;color:#4A5C47;"
				>
					<div style="width:90px;text-align:center;">Huỷ</div>
					<div style="width:90px;text-align:center;">{typing || recording ? 'Gửi' : 'Nói'}</div>
					<div style="width:90px;text-align:center;">Gõ</div>
				</div>
			</div>
			</div>
		</div>
	{:else}
		<div class="relative flex min-h-0 flex-1 flex-col overflow-hidden">
			<div class="flex shrink-0 items-center justify-between gap-2 px-4 pt-12">
				<button
					type="button"
					class="ng-btn flex h-11 items-center gap-1.5 rounded-[22px] bg-white px-4 text-15 font-medium text-[rgb(31,42,31)] shadow-[rgba(0,0,0,0.08)_0_4px_12px]"
					onclick={() => void goto(resolve(aiCenterRoutes.home))}
				>
					<NgIcon name="home" size={20} stroke="#3F7D3A" strokeWidth={2.2} />
					Trang chủ
				</button>
				<div class="flex items-center gap-2">
					<button
						type="button"
						class="ng-btn flex size-11 items-center justify-center rounded-full bg-white shadow-[rgba(0,0,0,0.08)_0_4px_12px]"
						aria-label="Lịch sử hội thoại"
						onclick={openHistory}
					>
						<NgIcon name="clock" size={20} stroke="#33432F" />
					</button>
					<button
						type="button"
						class="ng-btn flex size-11 items-center justify-center rounded-full bg-white shadow-[rgba(0,0,0,0.08)_0_4px_12px]"
						aria-label="Hội thoại mới"
						onclick={startNewConversation}
					>
						<NgIcon name="edit" size={20} stroke="#33432F" />
					</button>
					<button
						type="button"
						class="ng-btn flex h-11 items-center gap-1 rounded-[22px] bg-white px-3 text-15 font-medium text-[rgb(31,42,31)] shadow-[rgba(0,0,0,0.08)_0_4px_12px]"
						onclick={() => void goto('/profile')}
					>
						Hồ sơ
						<NgIcon name="chevron-right" size={18} stroke="#3F7D3A" strokeWidth={2.2} />
					</button>
				</div>
			</div>

			<main
				bind:this={scrollEl}
				class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pt-4 pb-3"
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
						class="rounded-[20px] border border-[rgb(227,236,223)] bg-white p-4 text-15 text-[rgb(74,92,71)]"
					>
						{aiCenterCopy.emptyDescription}
					</div>
				{/if}
				{#each controller.turns as turn (turn.id)}
					{#if turn.role === 'user'}
						<div
							class="ml-auto max-w-[290px] rounded-[20px_20px_6px_20px] bg-[rgb(63,125,58)] px-4 py-3 text-15 text-white"
						>
							<div class="mb-0.5 text-13 text-white/85">
								{turn.modality === 'VOICE' ? 'Bạn vừa nói' : 'Bạn hỏi'}
							</div>
							{turn.text}
						</div>
					{:else if turn.diagnosis}
						<DiagnosisTurnCard
							turn={turn}
							onRetake={openPhotoSheet}
							onOpenCase={openCaseDetail}
							onRetry={(turnId) => void controller.retryDiagnosis(turnId)}
							onDiscard={(turnId) => void controller.discardQueuedDiagnosis(turnId)}
						/>
					{:else if turn.kind === 'ANSWER' && turn.answer}
						<AiAnswerCard
							data={answerCardData(turn)}
							speaking={readAloud.speaking(turn.id)}
							onReadAloud={() => toggleAnswerRead(turn)}
							onFeedback={turn.answerId
								? (value) => submitFeedback(turn, value)
								: undefined}
						/>
					{:else if turn.kind === 'CLARIFY'}
						<article
							class="flex flex-col gap-3 rounded-[20px] border border-[rgb(227,236,223)] bg-white p-4"
						>
							<div class="flex items-start gap-2.5">
								<span
									class="flex size-8 shrink-0 items-center justify-center rounded-full bg-[rgb(238,247,232)] text-[rgb(63,125,58)]"
								>
									<NgIcon name="sparkle" size={17} stroke="#3F7D3A" strokeWidth={2.2} />
								</span>
								<div class="flex min-w-0 flex-1 flex-col gap-1">
									<span class="text-13 font-semibold text-[rgb(74,92,71)]">
										{aiCenterCopy.clarify.title}
									</span>
									<p class="m-0 text-17 leading-6 font-semibold">
										{turn.clarification?.question ?? turn.text}
									</p>
								</div>
							</div>
							{#if turn.clarification?.options.length}
								<span class="text-13 text-[rgb(74,92,71)]">{aiCenterCopy.clarify.hint}</span>
								<OptionChipGroup
									options={clarifyChoices(turn)}
									disabled={controller.sending}
									maxCandidates={turn.clarification.options.length}
									onchange={(value) => chooseClarify(turn, value)}
								/>
							{/if}
						</article>
					{:else if turn.kind === 'PROPOSAL'}
						{#if turn.answer?.conclusion}
							<p class="m-0 px-1 text-15">{turn.answer.conclusion}</p>
						{/if}
						{#if turn.captureSessionId}
							<ProposalCard
								captureSessionId={turn.captureSessionId}
								answerText={turn.text}
								{client}
								onConfirmed={() => {
									controller.clearCaptureSession();
									void refreshHousehold().catch(() => {});
								}}
							/>
						{:else}
							<InlineBanner
								tone="warn"
								title={aiCenterCopy.proposal.unsaved}
								description={turn.text || aiCenterCopy.proposal.unsavedHint}
							/>
						{/if}
					{:else if turn.kind === 'BLOCKED'}
						<article class="flex flex-col gap-2 rounded-[20px] bg-white p-4">
							<InlineBanner
								tone="danger"
								title={aiCenterCopy.blocked.title}
								description={blockedDescription(turn)}
							/>
							{#if turn.blockedReason}
								<p class="m-0 text-13 text-[rgb(74,92,71)]">
									{blockedReasonLabel(turn.blockedReason) ??
										aiCenterCopy.blocked.reasonCode(turn.blockedReason)}
								</p>
							{/if}
						</article>
					{:else}
						<p class="m-0 px-1 text-15">{turn.text}</p>
					{/if}
				{/each}

				{#if controller.sending}
					<div
						class="flex items-center gap-3 rounded-[20px] border border-[rgb(227,236,223)] bg-white p-4"
						role="status"
						aria-live="polite"
					>
						<VoiceWaveform animated compact />
						<span class="text-15 text-[rgb(74,92,71)]">{aiCenterCopy.processing}</span>
					</div>
				{/if}

			</main>

			<footer class="shrink-0 px-4 pb-6">
				{#if voiceInput.status === 'recording'}
					<div
						class="mb-2 flex items-center gap-2 rounded-full bg-white px-4 py-2 text-13 text-[rgb(74,92,71)]"
						role="status"
						aria-live="polite"
					>
						<VoiceWaveform animated compact />
						{aiCenterCopy.mic.recording}
					</div>
				{:else if voiceInput.status === 'transcribing' || voiceInput.status === 'requesting'}
					<div
						class="mb-2 flex items-center gap-2 rounded-full bg-white px-4 py-2 text-13 text-[rgb(74,92,71)]"
						role="status"
						aria-live="polite"
					>
						<VoiceWaveform animated compact />
						{voiceInput.status === 'transcribing'
							? aiCenterCopy.mic.transcribing
							: aiCenterCopy.mic.requesting}
					</div>
				{/if}
				<form onsubmit={submitFollowUp} class="m-0 flex items-center gap-2">
					<button
						type="button"
						class="ng-btn box-border flex size-[52px] shrink-0 items-center justify-center rounded-full border border-[rgb(220,232,212)] bg-white"
						aria-label="Chụp ảnh chẩn đoán"
						disabled={controller.scanningPhoto}
						onclick={openPhotoSheet}
					>
						<NgIcon name="scan-corners" size={22} stroke="#3F7D3A" />
					</button>
					<div
						class="ng-field box-border flex h-[52px] min-w-0 flex-1 items-center rounded-[26px] border border-[rgb(220,232,212)] bg-white px-[18px]"
					>
						<BasicInput
							bind:value={followUp}
							aria-label="Hỏi thêm"
							placeholder="Hỏi thêm…"
							style="font-size:17px;"
						/>
					</div>
					<button
						type="submit"
						class="ng-btn flex size-[52px] shrink-0 items-center justify-center rounded-full bg-[rgb(63,125,58)] shadow-[rgba(63,125,58,0.3)_0_6px_14px]"
						aria-label={followUp.trim() ? 'Gửi câu hỏi' : 'Nói bằng giọng nói'}
					>
						{#if followUp.trim()}
							<NgIcon name="chevron-right" size={24} stroke="#FFFFFF" strokeWidth={2.2} />
						{:else}
							<NgIcon name="mic" size={22} stroke="#FFFFFF" />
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
	title={photoDomain === 'LIVESTOCK'
		? 'Chẩn đoán ảnh vật nuôi'
		: photoDomain === 'AQUA'
			? 'Chẩn đoán ảnh thủy sản'
			: photoDomain === 'CROP'
				? 'Chẩn đoán ảnh cây trồng'
				: photoCopy.sheetTitle}
	description={photoDomain === 'LIVESTOCK'
		? 'Gửi ảnh vật nuôi để trợ lý chẩn đoán ngay trong hội thoại này.'
		: photoDomain === 'AQUA'
			? 'Gửi ảnh cá/tôm để trợ lý chẩn đoán ngay trong hội thoại này.'
			: photoCopy.sheetDescription}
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
		<SelectCombobox
			label={photoCopy.unitLabel}
			options={[{ value: '', label: photoCopy.unitPlaceholder }, ...photoUnits]}
			bind:value={photoUnitId}
			placeholder={photoCopy.unitPlaceholder}
			loading={photoUnitsLoading}
			searchable
		/>
	</div>
</BottomSheet>
