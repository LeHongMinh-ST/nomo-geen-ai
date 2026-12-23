<script lang="ts">
	import { onDestroy, onMount, untrack } from 'svelte';
	import {
		Badge,
		BottomSheet,
		Button,
		ErrorState,
		InlineBanner,
		SkeletonRow,
	} from '#lib/components';
	import {
		CaptureStatusBanner,
		createCaptureStore,
		DraftConfirmationCard,
		DraftEditSheet,
		DraftEntityRow,
		draftSpeechText,
		formatDraftRows,
		speakable,
		VoiceCaptureSheet,
	} from '#lib/features/capture';
	import { type ApiClient, api, apiErrorMessage } from '#lib/kernel/api';
	import { appOutbox } from '#lib/offline';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { aiCenterCopy, aiCenterRoutes } from '../ai-center-constants';
	import { buildDraftEditTargets, coerceDraftEditValue, type DraftEditTarget } from '../draft-edit';

	interface Props {
		captureSessionId: string;
		answerText?: string;
		/** Đổi khi một câu nói sau đó có thể đã lưu hoặc hủy bản nháp này. */
		revision?: string;
		/** Injectable API client for tests; defaults to the shared kernel client. */
		client?: ApiClient;
		onConfirmed?: () => void;
		/** Sends the next request in the same conversation. */
		onAsk?: (text: string) => void;
		onReadAloud?: (speechText: string) => void;
		/** Tự đọc diễn biến của thẻ: vừa sửa, đã lưu, đã hủy, lỗi. */
		onAnnounce?: (speechText: string) => void;
		readAloudSpeaking?: boolean;
		readAloudSupported?: boolean;
		readAloudError?: string;
	}

	let {
		captureSessionId,
		answerText,
		revision,
		client = api,
		onConfirmed,
		onAsk,
		onReadAloud,
		onAnnounce,
		readAloudSpeaking = false,
		readAloudSupported = true,
		readAloudError
	}: Props = $props();

	const store = createCaptureStore(untrack(() => client), {
		outbox: appOutbox,
		sessionId: untrack(() => captureSessionId),
	});
	let loaded = $state(false);
	let householdBefore = $state<Record<string, unknown> | null>(null);
	let editOpen = $state(false);
	let editTarget = $state<DraftEditTarget | null>(null);
	let fieldPickerOpen = $state(false);
	let fieldTargets = $state<DraftEditTarget[]>([]);
	let voiceEditOpen = $state(false);
	let voiceEditBusy = $state(false);
	let voiceEditError = $state('');
	let notified = false;

	const draft = $derived(store.draft);
	const rows = $derived(draft ? formatDraftRows(draft, { previous: householdBefore }) : []);
	const slotErrors = $derived(store.slotErrors);
	const saved = $derived(store.commit !== null || store.session?.state === 'DONE');
	const planSuggestions = $derived(store.commit?.planSuggestions ?? []);
	const canReadAloud = $derived(
		Boolean(onReadAloud) && readAloudSupported && rows.length > 0
	);
	const cancelled = $derived(store.session?.state === 'DISCARDED');
	const loadFailed = $derived(loaded && !store.session && Boolean(store.error));
	const gardenChecklist = $derived(store.session?.gardenChecklist ?? []);
	const checklistGroups = $derived([
		{
			state: 'COMPLETED' as const,
			label: aiCenterCopy.checklist.completed,
			items: gardenChecklist.filter((item) => item.state === 'COMPLETED'),
		},
		{
			state: 'MISSING' as const,
			label: aiCenterCopy.checklist.missing,
			items: gardenChecklist.filter((item) => item.state === 'MISSING'),
		},
		{
			state: 'DEFERRED' as const,
			label: aiCenterCopy.checklist.deferred,
			items: gardenChecklist.filter((item) => item.state === 'DEFERRED'),
		},
	]);

	$effect(() => {
		if (saved && !notified) {
			notified = true;
			onConfirmed?.();
			if (store.commit) {
				const names = planSuggestions.map((item) => item.speciesLabel).join(', ');
				onAnnounce?.(
					names
						? aiCenterCopy.proposal.makePlanSpeech(names)
						: aiCenterCopy.proposal.savedSpeech,
				);
			}
		}
	});

	onDestroy(() => {
		store.dispose();
	});

	async function loadSession(): Promise<void> {
		loaded = false;
		try {
			const [session, household] = await Promise.all([
				store.load(captureSessionId),
				client.getHousehold().catch(() => null)
			]);
			if (session?.drafts.some((item) => item.entityType === 'HOUSEHOLD_PROFILE') && household) {
				householdBefore = household.household as unknown as Record<string, unknown>;
			}
		} catch {
			// Rendered from store.error with retry.
		} finally {
			loaded = true;
		}
	}

	onMount(() => {
		void loadSession();
	});

	$effect(() => {
		if (revision) untrack(() => void reloadDraft());
	});

	async function confirmDraft(): Promise<void> {
		try {
			await store.confirm();
		} catch {
			// Stale/error state is rendered by DraftConfirmationCard.
			if (store.error) onAnnounce?.(store.error);
		}
	}

	async function reloadDraft(): Promise<void> {
		try {
			await store.reload();
		} catch {
			// Error is rendered by DraftConfirmationCard.
		}
	}

	async function cancelDraft(): Promise<void> {
		try {
			await store.cancel();
			onAnnounce?.(aiCenterCopy.proposal.cancelledHint);
		} catch {
			// Error is rendered by DraftConfirmationCard.
		}
	}

	function readAloudText(): string {
		return `${aiCenterCopy.proposal.readAloudIntro}. ${draftSpeechText(rows)}`;
	}

	function announceEdit(): void {
		const summary = store.session?.assistantQuestion;
		if (summary && canReadAloud) onAnnounce?.(speakable(aiCenterCopy.proposal.spokenPrompt(summary)));
	}

	function startReadAloud(): void {
		if (!canReadAloud) return;
		onReadAloud?.(readAloudText());
	}

	function openEdit(bundleIndex: number): void {
		const targets = buildDraftEditTargets(store.session, bundleIndex);
		const [first] = targets;
		if (!first) return;
		if (targets.length === 1) {
			editTarget = first;
			editOpen = true;
			return;
		}
		fieldTargets = targets;
		fieldPickerOpen = true;
	}

	function chooseFieldTarget(target: DraftEditTarget): void {
		fieldPickerOpen = false;
		editTarget = target;
		editOpen = true;
	}

	async function applyEdit(
		value: string,
		source: 'user_chip' | 'user_text' | 'user_voice'
	): Promise<void> {
		const target = editTarget;
		if (!target) return;
		const trimmed = value.trim();
		if (!trimmed) return;
		editOpen = false;
		voiceEditOpen = false;
		try {
			await store.correctField({
				draftId: target.draftId,
				path: target.path,
				value: coerceDraftEditValue(target.path, trimmed),
				source
			});
			editTarget = null;
			announceEdit();
		} catch {
			// store.error is rendered by DraftConfirmationCard.
		}
	}

	function openVoiceEdit(): void {
		if (!editTarget) return;
		editOpen = false;
		voiceEditError = '';
		voiceEditOpen = true;
	}

	async function transcribeAndApply(blob: Blob): Promise<void> {
		const target = editTarget;
		if (!target) return;
		voiceEditBusy = true;
		voiceEditError = '';
		try {
			const result = await client.transcribeAudio(blob);
			const transcript = result.transcript.trim();
			if (!transcript) {
				voiceEditError = aiCenterCopy.proposal.voiceEditUnclear;
				return;
			}
			await store.correctField({
				draftId: target.draftId,
				path: target.path,
				value: coerceDraftEditValue(target.path, transcript),
				source: 'user_voice'
			});
			voiceEditOpen = false;
			editTarget = null;
			announceEdit();
		} catch (cause) {
			voiceEditError = apiErrorMessage(cause);
		} finally {
			voiceEditBusy = false;
		}
	}
</script>

{#if !loaded && !store.session}
	<div
		class="flex flex-col gap-2 rounded-card border-[1.5px] border-card-border bg-white p-4"
		aria-busy="true"
	>
		<SkeletonRow />
		<p class="m-0 type-caption text-ink-2" role="status">{aiCenterCopy.proposal.loading}</p>
	</div>
{:else if loadFailed}
	<ErrorState
		title={aiCenterCopy.proposal.loadErrorTitle}
		description={store.error}
		actionLabel={aiCenterCopy.proposal.retry}
		onAction={() => void loadSession()}
	/>
{:else if saved}
	<div
		class="flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4"
	>
		<div class="flex items-center gap-2">
			<Badge compact tone="safe">{aiCenterCopy.proposal.saved}</Badge>
			<span class="type-caption text-ink-2">{aiCenterCopy.proposal.savedHint}</span>
		</div>
		<p class="m-0 type-caption text-ink-2">{aiCenterCopy.proposal.savedNextHint}</p>
		{#if rows.length}
			<div class="flex flex-col divide-y divide-line-soft">
				{#each rows as row (row.key)}
					<DraftEntityRow {row} editable={false} />
				{/each}
			</div>
		{/if}
		{#each planSuggestions as item (item.unitId)}
			<Button
				size="m"
				full
				onclick={() =>
					onAsk?.(aiCenterCopy.proposal.makePlanPrompt(item.speciesLabel, item.siteName))}
			>
				{aiCenterCopy.proposal.makePlan(item.speciesLabel)}
			</Button>
		{/each}
		<div class="grid grid-cols-2 gap-2.5">
			<Button variant="tonal-green" size="m" full onclick={() => void goto(resolve(aiCenterRoutes.home))}>
				{aiCenterCopy.proposal.savedHome}
			</Button>
			<Button variant="tonal-green" size="m" full onclick={() => void goto(resolve(aiCenterRoutes.voice))}>
				{aiCenterCopy.proposal.savedAi}
			</Button>
		</div>
	</div>
{:else if cancelled}
	<InlineBanner
		tone="warn"
		title={aiCenterCopy.proposal.cancelled}
		description={aiCenterCopy.proposal.cancelledHint}
	/>
{:else if draft}
	<div class="flex flex-col gap-2">
		{#if store.queued}
			<CaptureStatusBanner status="offline" />
		{/if}
		{#if gardenChecklist.length > 0}
			<section
				aria-label={aiCenterCopy.checklist.title}
				class="flex flex-col gap-2 rounded-card border border-line-soft bg-surface-tint p-3"
			>
				<h2 class="m-0 text-15 font-semibold text-ink">{aiCenterCopy.checklist.title}</h2>
				<div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
					{#each checklistGroups as group (group.state)}
						<div class="flex min-w-0 flex-col gap-1">
							<span class="type-caption font-semibold text-ink-2">{group.label}</span>
							{#if group.items.length === 0}
								<span class="type-caption text-ink-2">—</span>
							{:else}
								<ul class="m-0 flex list-none flex-col gap-1 p-0">
									{#each group.items as item (item.field)}
										<li class="type-caption break-words text-ink">
											{item.label}: <span class="text-ink-2">{group.label}</span>
										</li>
									{/each}
								</ul>
							{/if}
						</div>
					{/each}
				</div>
			</section>
		{/if}
		<DraftConfirmationCard
			{draft}
			previous={householdBefore}
			badge={aiCenterCopy.proposal.unsaved}
			saveHint={aiCenterCopy.proposal.unsavedHint}
			loading={store.loading}
			stale={store.stale}
			error={store.error || undefined}
			{slotErrors}
			onConfirm={confirmDraft}
			onEdit={openEdit}
			onCancel={cancelDraft}
			onReload={reloadDraft}
			onReadAloud={canReadAloud ? startReadAloud : undefined}
			{readAloudSpeaking}
			readAloudDisabled={store.loading}
		/>
		{#if readAloudError}
			<InlineBanner
				tone="danger"
				title={aiCenterCopy.readAloudErrorTitle}
				description={readAloudError}
			/>
		{/if}
	</div>
{:else}
	<InlineBanner tone="info" description={answerText || aiCenterCopy.proposal.unsavedHint} />
{/if}

<BottomSheet
	bind:open={fieldPickerOpen}
	title={aiCenterCopy.proposal.fieldPickerTitle}
	description={aiCenterCopy.proposal.fieldPickerDescription}
>
	<div class="mt-2 flex flex-col gap-2">
		{#each fieldTargets as target (target.path)}
			<button
				type="button"
				class="flex min-h-11 w-full flex-col gap-0.5 rounded-block border border-line-soft bg-surface-tint px-3 py-2 text-left text-ink active:bg-mint-50"
				onclick={() => chooseFieldTarget(target)}
			>
				<span class="text-15 font-semibold text-green-700">{target.fieldLabel}</span>
				<span class="break-words type-caption text-ink-2">{target.value || '—'}</span>
			</button>
		{/each}
		<Button variant="tonal-green" size="dialog" full onclick={() => (fieldPickerOpen = false)}>
			{aiCenterCopy.proposal.cancel}
		</Button>
	</div>
</BottomSheet>

<DraftEditSheet
	bind:open={editOpen}
	title={aiCenterCopy.proposal.editTitle}
	fieldLabel={editTarget?.fieldLabel ?? ''}
	options={editTarget?.options ?? []}
	value={editTarget?.value ?? ''}
	allowText={editTarget?.allowText ?? true}
	allowSkip={false}
	onVoice={openVoiceEdit}
	onchoose={(value, source) => void applyEdit(value, source)}
	oncancel={() => (editTarget = null)}
/>

<VoiceCaptureSheet
	bind:open={voiceEditOpen}
	title={aiCenterCopy.proposal.voiceEditTitle}
	contextLabel={editTarget ? aiCenterCopy.proposal.voiceEditContext(editTarget.fieldLabel) : undefined}
	processing={voiceEditBusy}
	errorMessage={voiceEditError || undefined}
	onRecorded={(blob) => void transcribeAndApply(blob)}
	onSubmitText={(text) => void applyEdit(text, 'user_text')}
	onRetry={() => (voiceEditError = '')}
	oncancel={() => {
		voiceEditError = '';
		editTarget = null;
	}}
/>
