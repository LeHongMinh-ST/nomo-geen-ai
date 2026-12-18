<script lang="ts">
	import { onDestroy, onMount, untrack } from 'svelte';
	import { Badge, ErrorState, InlineBanner, SkeletonRow } from '#lib/components';
	import {
		CaptureStatusBanner,
		createCaptureStore,
		DraftConfirmationCard,
		DraftEditSheet,
		DraftEntityRow,
		formatDraftRows,
		VoiceCaptureSheet,
	} from '#lib/features/capture';
	import { type ApiClient, api, apiErrorMessage } from '#lib/kernel/api';
	import { appOutbox } from '#lib/offline';
	import { aiCenterCopy } from '../ai-center-constants';
	import { buildDraftEditTarget, coerceDraftEditValue, type DraftEditTarget } from '../draft-edit';

	interface Props {
		captureSessionId: string;
		answerText?: string;
		/** Injectable API client for tests; defaults to the shared kernel client. */
		client?: ApiClient;
		onConfirmed?: () => void;
	}

	let {
		captureSessionId,
		answerText,
		client = api,
		onConfirmed
	}: Props = $props();

	const store = createCaptureStore(untrack(() => client), { outbox: appOutbox });
	let loaded = $state(false);
	let editOpen = $state(false);
	let editTarget = $state<DraftEditTarget | null>(null);
	let voiceEditOpen = $state(false);
	let voiceEditBusy = $state(false);
	let voiceEditError = $state('');
	let notified = false;

	const draft = $derived(store.draft);
	const rows = $derived(draft ? formatDraftRows(draft) : []);
	const saved = $derived(store.commit !== null || store.session?.state === 'DONE');
	const cancelled = $derived(store.session?.state === 'DISCARDED');
	const loadFailed = $derived(loaded && !store.session && Boolean(store.error));

	$effect(() => {
		if (saved && !notified) {
			notified = true;
			onConfirmed?.();
		}
	});

	onDestroy(() => store.dispose());

	async function loadSession(): Promise<void> {
		loaded = false;
		try {
			await store.load(captureSessionId);
		} catch {
			// Rendered from store.error with retry.
		} finally {
			loaded = true;
		}
	}

	onMount(() => {
		void loadSession();
	});

	async function confirmDraft(): Promise<void> {
		try {
			await store.confirm();
		} catch {
			// Stale/error state is rendered by DraftConfirmationCard.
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
		} catch {
			// Error is rendered by DraftConfirmationCard.
		}
	}

	function openEdit(bundleIndex: number): void {
		const target = buildDraftEditTarget(store.session, bundleIndex);
		if (!target) return;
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
				voiceEditError = 'Em chưa nghe rõ. Cô thử nói lại hoặc gõ tay giúp em.';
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
		{#if rows.length}
			<div class="flex flex-col gap-2">
				{#each rows as row (row.key)}
					<DraftEntityRow {row} editable={false} />
				{/each}
			</div>
		{/if}
	</div>
{:else if cancelled}
	<InlineBanner
		tone="warn"
		title={aiCenterCopy.proposal.cancelled}
		description={aiCenterCopy.proposal.cancelledHint}
	/>
{:else if draft}
	<div class="flex flex-col gap-2">
		<div class="flex items-center gap-2">
			<Badge compact tone="warn">{aiCenterCopy.proposal.unsaved}</Badge>
			<span class="type-caption text-ink-2">{aiCenterCopy.proposal.unsavedHint}</span>
		</div>
		{#if store.queued}
			<CaptureStatusBanner status="offline" />
		{/if}
		<DraftConfirmationCard
			{draft}
			contextLabel={aiCenterCopy.proposal.contextLabel}
			loading={store.loading}
			stale={store.stale}
			error={store.error || undefined}
			onConfirm={confirmDraft}
			onEdit={openEdit}
			onCancel={cancelDraft}
			onReload={reloadDraft}
		/>
	</div>
{:else}
	<InlineBanner tone="info" description={answerText || aiCenterCopy.proposal.unsavedHint} />
{/if}

<DraftEditSheet
	bind:open={editOpen}
	title="Sửa thông tin"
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
