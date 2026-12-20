<script lang="ts">
	import { onDestroy, onMount, untrack } from 'svelte';
	import {
		BottomSheet,
		Button,
		ChatComposer,
		EmptyState,
		ErrorState,
		Icon,
		IconButton,
		InlineBanner,
		SelectCombobox,
		SkeletonRow,
	} from '#lib/components';
	import {
		AiAnswerCard,
		answerSpeechText,
		ChatHistoryList,
		createReadAloud,
		SuggestedQuestionChips,
	} from '#lib/features/assistant';
	import { refreshHousehold } from '#lib/features/auth';
	import { type CaptureChoice, OptionChipGroup } from '#lib/features/capture';
	import {
		diagnosisCopy,
		pickCapturedImageFile,
		pickImageFile,
		previewUrlForBlob,
		revokePreviewUrl,
	} from '#lib/features/diagnosis';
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
		/** Injectable API client for tests; defaults to the shared kernel client. */
		client?: ApiClient;
	}

	let { client }: Props = $props();
	const apiClient = untrack(() => client ?? api);
	const controller = createAiCenterController(apiClient, {
		loadOutbox: async () => (await import('#lib/offline')).appOutbox,
	});
	const readAloud = createReadAloud(() => apiClient);
	const photoCopy = aiCenterCopy.diagnosis;

	let draft = $state('');
	let online = $state(isNavigatorOnline());
	let historyOpen = $state(false);
	let openingId = $state<string | null>(null);
	let failedConversationId = $state<string | null>(null);
	let scrollEl = $state<HTMLElement | null>(null);
	let photoOpen = $state(false);
	let photoFile = $state<File | null>(null);
	let photoFilename = $state('');
	let photoPreviewUrl = $state('');
	let photoUnitId = $state('');
	let photoUnits = $state<Array<{ value: string; label: string }>>([]);
	let photoUnitsLoading = $state(false);

	function handleOnline(): void {
		online = true;
	}

	function handleOffline(): void {
		online = false;
	}

	const historyItems = $derived(controller.history.map(historyItemFromConversation));

	const voiceInput = createVoiceInput({
		transcribe: (blob) => apiClient.transcribeAudio(blob),
		onTranscript: (transcript) => {
			void sendText(transcript, 'VOICE');
		},
	});

	$effect(() => {
		// Keep the latest turn in view as the conversation grows.
		void controller.turns.length;
		void controller.sending;
		void controller.error;
		if (scrollEl) scrollEl.scrollTop = scrollEl.scrollHeight;
	});

	onMount(() => {
		window.addEventListener('online', handleOnline);
		window.addEventListener('offline', handleOffline);
		online = isNavigatorOnline();
		const initialQuestion = initialQuestionFromSearch(page.url.search);
		if (initialQuestion) void sendText(initialQuestion, 'TEXT');
	});

	onDestroy(() => {
		window.removeEventListener('online', handleOnline);
		window.removeEventListener('offline', handleOffline);
		voiceInput.cancel();
		readAloud.stop();
		revokePreviewUrl(photoPreviewUrl);
		controller.dispose();
	});

	function resetPhotoDraft(): void {
		revokePreviewUrl(photoPreviewUrl);
		photoPreviewUrl = '';
		photoFile = null;
		photoFilename = '';
		photoUnitId = '';
	}

	function openPhotoSheet(): void {
		readAloud.stop();
		resetPhotoDraft();
		photoOpen = true;
		void loadPhotoUnits();
	}

	async function loadPhotoUnits(): Promise<void> {
		photoUnitsLoading = true;
		try {
			const profile = await apiClient.getFarmProfile();
			photoUnits = profile.sites.flatMap((site) =>
				(site.units ?? []).map((unit) => ({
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

	async function choosePhoto(source: 'camera' | 'gallery'): Promise<void> {
		try {
			const file =
				source === 'camera' ? await pickCapturedImageFile() : await pickImageFile();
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
		await controller.scanPhoto({ file, filename, ...(unitId ? { unitId } : {}) });
	}

	function openCaseDetail(caseId: string): void {
		if (!caseId) return;
		void goto(`${resolve(aiCenterRoutes.diagnosis)}?case=${encodeURIComponent(caseId)}`);
	}

	async function sendText(value: string, modality: 'TEXT' | 'VOICE' | 'CHIP' = 'TEXT') {
		const text = value.trim();
		if (!text || controller.sending) return;
		if (modality === 'TEXT') draft = '';
		voiceInput.clearError();
		readAloud.stop();
		await controller.sendMessage(text, modality);
	}

	function toggleVoice(): void {
		if (voiceInput.status === 'recording' || voiceInput.status === 'requesting') {
			voiceInput.stop();
			return;
		}
		if (voiceInput.status === 'idle') {
			readAloud.stop();
			void voiceInput.start();
		}
	}

	function clarifyChoices(turn: AssistantTurn): CaptureChoice[] {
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

	function startNewConversation(): void {
		readAloud.stop();
		voiceInput.cancel();
		voiceInput.clearError();
		controller.startNewConversation();
		draft = '';
		historyOpen = false;
		failedConversationId = null;
	}

	async function selectConversation(item: { id: string }): Promise<void> {
		failedConversationId = null;
		openingId = item.id;
		readAloud.stop();
		voiceInput.cancel();
		voiceInput.clearError();
		const opened = await controller.openConversation(item.id);
		openingId = null;
		if (opened) {
			historyOpen = false;
		} else {
			failedConversationId = item.id;
		}
	}
</script>

<svelte:head>
	<title>{aiCenterCopy.title} — NomoGreen AI</title>
	<meta name="description" content={aiCenterCopy.metaDescription} />
</svelte:head>

<div class="app-frame flex h-dvh flex-col bg-white">
	<header
		class="safe-top-header sticky top-0 z-20 flex shrink-0 items-center gap-2 bg-white px-3.5 pb-2 shadow-lift-1"
	>
		<IconButton
			label={aiCenterCopy.backLabel}
			icon="arrow-left"
			variant="plain"
			onclick={() => goBack(resolve(aiCenterRoutes.home))}
		/>
		<div class="min-w-0 flex-1">
			<h1 class="m-0 truncate text-18 leading-7 font-semibold text-ink">{aiCenterCopy.title}</h1>
		</div>
		<IconButton
			label={aiCenterCopy.historyLabel}
			icon="history"
			variant="white"
			onclick={openHistory}
		/>
		<IconButton
			label={aiCenterCopy.newConversationLabel}
			icon="plus"
			variant="white"
			onclick={startNewConversation}
		/>
	</header>

	<main bind:this={scrollEl} class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4">
		{#if !online}
			<InlineBanner
				tone="warn"
				title={aiCenterCopy.offline.title}
				description={aiCenterCopy.offline.description}
			/>
		{/if}

		{#if controller.turns.length === 0 && !controller.sending && !controller.error}
			<EmptyState
				title={aiCenterCopy.emptyTitle}
				description={aiCenterCopy.emptyDescription}
			/>
			<SuggestedQuestionChips
				questions={[...aiCenterCopy.starterQuestions]}
				title={aiCenterCopy.starterTitle}
				onselect={(question) => void sendText(question.value, 'CHIP')}
			/>
		{:else}
			{#each controller.turns as turn (turn.id)}
				{#if turn.role === 'user'}
					<div class="flex justify-end">
						<div class="flex max-w-[300px] flex-col items-end gap-1">
							<p
								class="m-0 break-words rounded-[20px_20px_6px_20px] bg-blue-600 px-4 py-2.5 text-15 leading-[22px] text-white"
							>
								{turn.text}
							</p>
							{#if turn.modality === 'VOICE'}
								<span class="type-caption text-ink-2">Giọng nói</span>
							{/if}
						</div>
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
						data={turn.answer}
						speaking={readAloud.speaking(turn.id)}
						onReadAloud={() => readTurn(turn)}
						onFeedback={turn.answerId
							? (value) => submitFeedback(turn, value)
							: undefined}
					/>
				{:else if turn.kind === 'CLARIFY'}
					<article
						class="flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4 text-ink"
					>
						<div class="flex items-start gap-2.5">
							<span
								class="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-pill bg-white text-green-700 shadow-inset-ring"
							>
								<Icon name="chat" size={18} strokeWidth={1.75} />
							</span>
							<div class="flex min-w-0 flex-1 flex-col gap-1">
								<span class="type-caption text-ink-2">{aiCenterCopy.clarify.title}</span>
								<p class="m-0 text-17 leading-6 font-semibold text-ink">
									{turn.clarification?.question ?? turn.text}
								</p>
							</div>
						</div>
						{#if turn.clarification?.options.length}
							<span class="type-caption text-ink-2">{aiCenterCopy.clarify.hint}</span>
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
						<p class="m-0 px-1 type-body text-ink">{turn.answer.conclusion}</p>
					{/if}
					{#if turn.captureSessionId}
						<ProposalCard
							captureSessionId={turn.captureSessionId}
							answerText={turn.text}
							client={apiClient}
							onConfirmed={() => {
								controller.clearCaptureSession();
								void refreshHousehold().catch(() => {
									// The saved proposal is on the server; profile refresh is best effort.
								});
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
					<article
						class="flex flex-col gap-2 rounded-card border-[1.5px] border-card-border bg-white p-4"
					>
						<InlineBanner
							tone="danger"
							title={aiCenterCopy.blocked.title}
							description={blockedDescription(turn)}
						/>
						{#if turn.blockedReason}
							<p class="m-0 type-caption text-ink-2">
								{blockedReasonLabel(turn.blockedReason) ?? aiCenterCopy.blocked.reasonCode(turn.blockedReason)}
							</p>
						{/if}
					</article>
				{:else}
					<p class="m-0 px-1 type-body text-ink">{turn.text}</p>
				{/if}
			{/each}

			{#if controller.sending}
				<div
					class="flex items-center gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4"
					role="status"
					aria-live="polite"
				>
					<VoiceWaveform animated compact />
					<span class="type-body text-ink-2">{aiCenterCopy.processing}</span>
				</div>
			{/if}
		{/if}

		{#if controller.error}
			<ErrorState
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

		{#if voiceInput.error && controller.turns.length > 0}
			<SuggestedQuestionChips
				questions={[...aiCenterCopy.starterQuestions]}
				title={aiCenterCopy.starterTitle}
				onselect={(question) => void sendText(question.value, 'CHIP')}
			/>
		{/if}
	</main>

	<footer
		class="sticky bottom-0 z-20 flex shrink-0 flex-col gap-2 border-t border-line-soft bg-white px-3.5 pt-2 pb-[calc(8px+env(safe-area-inset-bottom,0px))]"
	>
		{#if voiceInput.status === 'recording'}
			<div
				class="flex items-center gap-3 rounded-card border border-mint-200 bg-mint-50 p-3"
				role="status"
				aria-live="polite"
			>
				<VoiceWaveform animated compact />
				<div class="flex min-w-0 flex-1 flex-col">
					<p class="m-0 text-14 font-medium text-ink">{aiCenterCopy.mic.recording}</p>
					<p class="m-0 type-caption text-ink-2">{aiCenterCopy.mic.recordingHint}</p>
				</div>
				<Button variant="primary" size="m" onclick={() => voiceInput.stop()}>
					{aiCenterCopy.mic.stopLabel}
				</Button>
			</div>
		{:else if voiceInput.status === 'transcribing' || voiceInput.status === 'requesting'}
			<div
				class="flex items-center gap-3 rounded-card border border-line-soft bg-surface-tint p-3"
				role="status"
				aria-live="polite"
			>
				<VoiceWaveform animated compact />
				<span class="type-body text-ink-2">
					{voiceInput.status === 'transcribing'
						? aiCenterCopy.mic.transcribing
						: aiCenterCopy.mic.requesting}
				</span>
			</div>
		{/if}
		{#if voiceInput.error}
			<InlineBanner
				tone="warn"
				title={aiCenterCopy.mic.errorTitle}
				description={voiceInput.error}
				actionLabel={aiCenterCopy.retry}
				onAction={toggleVoice}
			/>
		{/if}
		<ChatComposer
			bind:value={draft}
			placeholder={aiCenterCopy.composerPlaceholder}
			onSend={(text) => void sendText(text, 'TEXT')}
			onCamera={openPhotoSheet}
			cameraDisabled={controller.scanningPhoto}
			onVoice={toggleVoice}
		/>
	</footer>
</div>

<BottomSheet bind:open={historyOpen} title={aiCenterCopy.history.title} description={aiCenterCopy.history.subtitle}>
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
				<SkeletonRow />
				<span class="type-caption text-ink-2" role="status">{aiCenterCopy.history.loading}</span>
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
	title={photoCopy.sheetTitle}
	description={photoCopy.sheetDescription}
>
	<div class="mt-1 flex flex-col gap-3 overflow-y-auto">
		{#if photoFile}
			<img
				src={photoPreviewUrl}
				alt={photoCopy.previewAlt}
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
				<Button variant="primary" size="l" full onclick={() => void choosePhoto('camera')}>
					{photoCopy.captureButton}
				</Button>
				<Button variant="tonal-green" size="l" full onclick={() => void choosePhoto('gallery')}>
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
