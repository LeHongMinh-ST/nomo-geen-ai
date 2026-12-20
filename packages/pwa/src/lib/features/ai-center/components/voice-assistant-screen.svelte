<script lang="ts">
	import { onDestroy, onMount, untrack } from 'svelte';
	import { BottomSheet, InlineBanner, Logo, MockInput } from '#lib/components';
	import {
		AiAnswerCard,
		answerSpeechText,
		ChatHistoryList,
		createReadAloud,
	} from '#lib/features/assistant';
	import { refreshHousehold } from '#lib/features/auth';
	import { OptionChipGroup } from '#lib/features/capture';
	import { diagnosisCopy, pickImageFile } from '#lib/features/diagnosis';
	import { NgIcon } from '#lib/features/redesign';
	import { VoiceWaveform } from '#lib/features/voice';
	import { type ApiClient, api } from '#lib/kernel/api';
	import { goBack } from '#lib/kernel/navigation/app-navigation';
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
	const voiceInput = createVoiceInput({
		transcribe: (blob) => apiClient.transcribeAudio(blob),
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
	let photoLoading = $state(false);
	let scrollEl = $state<HTMLElement | null>(null);
	let online = $state(isNavigatorOnline());

	const historyItems = $derived(controller.history.map(historyItemFromConversation));
	const suggestions = aiCenterCopy.starterQuestions.slice(0, 3);
	const recording = $derived(
		voiceInput.status === 'recording' || voiceInput.status === 'requesting',
	);

	function handleOnline(): void {
		online = true;
	}

	function handleOffline(): void {
		online = false;
	}

	$effect(() => {
		void controller.turns.length;
		void controller.sending;
		if (scrollEl) scrollEl.scrollTop = scrollEl.scrollHeight;
	});

	onMount(() => {
		window.addEventListener('online', handleOnline);
		window.addEventListener('offline', handleOffline);
		online = isNavigatorOnline();
		const initial = initialQuestionFromSearch(page.url.search);
		if (initial) {
			question = initial;
			void sendText(initial, 'TEXT');
		}
		if (page.url.searchParams.get('stage') === 'answer') stage = 'answer';
	});

	onDestroy(() => {
		window.removeEventListener('online', handleOnline);
		window.removeEventListener('offline', handleOffline);
		voiceInput.cancel();
		readAloud.stop();
		controller.dispose();
	});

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
		stage = 'answer';
		await controller.sendMessage(text, modality);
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
		readAloud.stop();
		voiceInput.cancel();
		voiceInput.clearError();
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

	function readTurn(turn: AssistantTurn): void {
		if (!turn.answer) return;
		void readAloud.toggle(turn.id, answerSpeechText(turn.answer));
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

	async function choosePhoto(): Promise<void> {
		if (photoLoading || controller.scanningPhoto) return;
		photoLoading = true;
		try {
			const file = await pickImageFile();
			if (!file) return;
			stage = 'answer';
			await controller.scanPhoto({
				file,
				filename: file.name || diagnosisCopy.camera.photoFilename,
			});
		} catch {
			// The diagnosis turn surfaces its own retry state.
		} finally {
			photoLoading = false;
		}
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
	class="ng-frame ng-frame--flow"
	style="background:linear-gradient(rgb(244,248,241) 0%,rgb(230,240,226) 100%);"
>
	{#if stage === 'listening'}
		<div class="relative flex min-h-[844px] flex-1 flex-col px-4 pt-12 pb-6">
			<button
				type="button"
				class="ng-btn"
				aria-label="Quay lại"
				onclick={() => goBack(resolve(aiCenterRoutes.home))}
				style="position:absolute;left:16px;top:52px;width:44px;height:44px;border-radius:50%;background:rgb(255,255,255);box-shadow:rgba(30,60,30,0.08) 0 2px 8px;display:flex;align-items:center;justify-content:center;"
			>
				<NgIcon name="chevron-left" size={22} stroke="#33432F" strokeWidth={2.2} />
			</button>

			<div class="flex justify-center">
				<Logo width={150} />
			</div>

			<div
				class="relative mx-auto mt-10 flex size-[240px] shrink-0 items-center justify-center"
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
						<MockInput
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
							? 'Đang nghe cô nói…'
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
			{#if voiceInput.error}
				<div class="mt-3">
					<InlineBanner
						tone="warn"
						title={aiCenterCopy.mic.errorTitle}
						description={voiceInput.error}
					/>
				</div>
			{/if}

			<div class="mt-4 flex gap-2 overflow-x-auto pb-1">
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

			<div class="mt-auto pt-6">
				<div class="flex items-center justify-around px-8">
					<button
						type="button"
						class="ng-btn flex size-14 items-center justify-center rounded-full bg-white shadow-[rgba(30,60,30,0.08)_0_2px_8px]"
						aria-label="Huỷ"
						onclick={() => void goto(resolve(aiCenterRoutes.home))}
					>
						<NgIcon name="x" size={22} stroke="#33432F" strokeWidth={2.2} />
					</button>
					<button
						type="button"
						class="ng-btn box-border flex size-20 items-center justify-center rounded-full border-4 border-[rgb(169,211,160)] bg-white"
						aria-label={typing ? 'Gửi câu hỏi' : recording ? 'Dừng và gửi' : 'Bắt đầu nói'}
						onclick={primaryAction}
					>
						{#if typing}
							<NgIcon name="chevron-right" size={30} stroke="#3F7D3A" strokeWidth={2.4} />
						{:else if recording}
							<span class="size-[26px] rounded-[8px] bg-[rgb(63,125,58)]"></span>
						{:else}
							<NgIcon name="mic" size={32} stroke="#3F7D3A" strokeWidth={2.2} />
						{/if}
					</button>
					<button
						type="button"
						class="ng-btn flex size-14 items-center justify-center rounded-full bg-white shadow-[rgba(30,60,30,0.08)_0_2px_8px]"
						aria-label="Gõ câu hỏi"
						aria-pressed={typing}
						onclick={typing ? () => (typing = false) : startTyping}
					>
						<NgIcon name="keyboard" size={24} stroke="#33432F" />
					</button>
				</div>
				<div
					class="mt-3 flex items-start justify-around px-4 text-13 font-medium text-[rgb(74,92,71)]"
				>
					<div class="w-24 text-center">Huỷ</div>
					<div class="w-24 text-center">{typing ? 'Gửi' : 'Nói'}</div>
					<div class="w-24 text-center">Gõ</div>
				</div>
			</div>
		</div>
	{:else}
		<div class="relative flex min-h-[844px] flex-1 flex-col">
			<div class="flex items-center justify-between gap-2 px-4 pt-12">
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
							onRetake={choosePhoto}
							onOpenCase={openCaseDetail}
							onRetry={(turnId) => void controller.retryDiagnosis(turnId)}
							onDiscard={(turnId) => void controller.discardQueuedDiagnosis(turnId)}
						/>
					{:else if turn.kind === 'ANSWER' && turn.answer}
						<AiAnswerCard
							data={turn.answer}
							speaking={readAloud.speaking(turn.id)}
							onReadAloud={() => readTurn(turn)}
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

				{#if controller.error}
					<InlineBanner
						tone="danger"
						title={aiCenterCopy.errorTitle}
						description={controller.error}
						actionLabel={aiCenterCopy.retry}
						onAction={() => void controller.retryLast()}
					/>
				{/if}
				{#if readAloud.error}
					<InlineBanner
						tone="danger"
						title={aiCenterCopy.readAloudErrorTitle}
						description={readAloud.error}
					/>
				{/if}
				{#if voiceInput.error}
					<InlineBanner
						tone="warn"
						title={aiCenterCopy.mic.errorTitle}
						description={voiceInput.error}
					/>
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
						disabled={photoLoading || controller.scanningPhoto}
						onclick={() => void choosePhoto()}
					>
						<NgIcon name="scan-corners" size={22} stroke="#3F7D3A" />
					</button>
					<div
						class="ng-field box-border flex h-[52px] min-w-0 flex-1 items-center rounded-[26px] border border-[rgb(220,232,212)] bg-white px-[18px]"
					>
						<MockInput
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
