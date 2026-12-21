<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import { captureCopy } from '../constants';
	import { formatDraftRows, formatSlotLabel } from '../draft-display';
	import type { DraftSlotError, EntityDraft } from '../types';
	import DraftEntityRow from './DraftEntityRow.svelte';
	import DraftSchedulePreview from './DraftSchedulePreview.svelte';

	interface Props {
		draft: EntityDraft;
		contextLabel: string;
		title?: string;
		loading?: boolean;
		disabled?: boolean;
		stale?: boolean;
		staleMessage?: string;
		error?: string;
		slotErrors?: DraftSlotError[];
		readAloudSpeaking?: boolean;
		readAloudDisabled?: boolean;
		confirmLabel?: string;
		editLabel?: string;
		cancelLabel?: string;
		reloadLabel?: string;
		onConfirm?: () => void;
		onEdit?: (bundleIndex: number) => void;
		onCancel?: () => void;
		onReload?: () => void;
		onReadAloud?: () => void;
		previous?: Record<string, unknown> | null;
		class?: string;
	}

	let {
		draft,
		contextLabel,
		title = captureCopy.draft.title,
		loading = false,
		disabled = false,
		stale = false,
		staleMessage,
		error,
		slotErrors,
		readAloudSpeaking = false,
		readAloudDisabled = false,
		confirmLabel = captureCopy.draft.confirmLabel,
		editLabel = captureCopy.draft.editLabel,
		cancelLabel = captureCopy.draft.cancelLabel,
		reloadLabel = captureCopy.draft.reload,
		onConfirm,
		onEdit,
		onCancel,
		onReload,
		onReadAloud,
		previous = null,
		class: className = ''
	}: Props = $props();

	const rows = $derived(formatDraftRows(draft, { previous }));
	const unverified = $derived(draft.species_status === 'UNVERIFIED');
	const warnings = $derived(draft.warnings ?? []);
	const busy = $derived(loading || disabled);
	const validationErrors = $derived(
		slotErrors?.length ? slotErrors : (draft.validation_errors ?? [])
	);
	const missingLabels = $derived((draft.missing_required ?? []).map(formatSlotLabel));

	function errorFieldKey(item: DraftSlotError): string {
		const raw = (item.slot_code ?? item.path ?? '').trim();
		if (!raw || /^bundle\[\d+\]$/.test(raw)) return '';
		const stripped = raw.replace(/^bundle\[\d+\]\./, '').replace(/^payload\./, '');
		const dot = stripped.lastIndexOf('.');
		return dot >= 0 ? stripped.slice(dot + 1) : stripped;
	}

	function bundleIndexForError(item: DraftSlotError): number | undefined {
		if (item.path) {
			const match = /^bundle\[(\d+)\](?:\.|$)/.exec(item.path);
			if (match) {
				const index = Number(match[1]);
				return rows.some((row) => row.bundleIndex === index) ? index : undefined;
			}
		}
		const key = errorFieldKey(item);
		if (!key) return undefined;
		return rows.find((row) => row.fieldLines.some((line) => line.key === key))?.bundleIndex;
	}

	function rowErrors(bundleIndex: number): string[] {
		return validationErrors
			.filter((item) => bundleIndexForError(item) === bundleIndex)
			.map((item) => {
				const key = errorFieldKey(item);
				return key ? `${formatSlotLabel(key)}: ${item.message}` : item.message;
			});
	}

	const unassignedErrors = $derived(
		validationErrors.filter((item) => bundleIndexForError(item) === undefined)
	);
</script>

<article
	class={`overflow-hidden rounded-card border-[1.5px] border-card-border bg-white text-ink ${className}`}
	aria-busy={loading || undefined}
>
	<header class="flex items-start gap-3 border-b border-line-soft bg-mint-50 p-4">
		<span class="flex size-11 shrink-0 items-center justify-center rounded-pill bg-white text-green-700 shadow-inset-ring">
			<Icon name="chat" size={22} strokeWidth={1.75} />
		</span>
		<div class="flex min-w-0 flex-1 flex-col gap-1">
			<h2 class="type-card-title m-0 text-ink">{title}</h2>
			<p class="m-0 type-caption text-ink-2">{contextLabel}</p>
			{#if draft.draft_version !== undefined}
				<span class="type-caption text-ink-2">{captureCopy.draft.draftVersion(draft.draft_version)}</span>
			{/if}
		</div>
		{#if onReadAloud}
			<Button
				variant="tonal-green"
				size="m"
				disabled={busy || readAloudDisabled}
				aria-label={readAloudSpeaking
					? captureCopy.draft.readAloudStopAria
					: captureCopy.draft.readAloudAria}
				aria-pressed={readAloudSpeaking}
				onclick={onReadAloud}
			>
				<Icon name={readAloudSpeaking ? 'loa' : 'giong-noi'} size={16} strokeWidth={1.75} />
				{readAloudSpeaking ? captureCopy.draft.readAloudStop : captureCopy.draft.readAloud}
			</Button>
		{/if}
	</header>

	<div class="flex flex-col gap-3 p-4">
		{#if loading}
			<p class="m-0 type-caption text-ink-2" role="status">{captureCopy.draft.savingDraft}</p>
		{/if}
		{#if stale}
			<InlineBanner
				tone="warn"
				title={captureCopy.draft.staleTitle}
				description={staleMessage ?? captureCopy.draft.staleDetail}
				actionLabel={onReload ? reloadLabel : undefined}
				onAction={onReload}
			/>
		{/if}
		{#if rows.length}
			<div class="flex flex-col gap-2">
				{#each rows as row (row.key)}
					<DraftEntityRow
						{row}
						editable={Boolean(onEdit) && !busy && !stale}
						errors={rowErrors(row.bundleIndex)}
						onedit={onEdit}
					/>
				{/each}
			</div>
		{:else}
			<p class="m-0 type-body text-ink-2">{captureCopy.draft.emptyContent}</p>
		{/if}
		{#if unassignedErrors.length}
			<div class="flex flex-col gap-1 rounded-block border border-red-border bg-red-50 p-3" role="alert">
				{#each unassignedErrors as item, index (`error-${index}`)}
					<p class="m-0 type-caption text-red-ink">
						? {errorFieldKey(item) ? `${formatSlotLabel(errorFieldKey(item))}: ` : ''}{item.message}
					</p>
				{/each}
			</div>
		{/if}

		{#if draft.schedule_preview?.length}
			<div class="rounded-block border border-line-soft bg-surface-tint p-3">
				<DraftSchedulePreview items={draft.schedule_preview} />
			</div>
		{:else}
			<DraftSchedulePreview items={[]} />
		{/if}

		{#if unverified}
			<InlineBanner
				tone="warn"
				title={captureCopy.draft.unverifiedTitle}
				description={captureCopy.draft.unverifiedDescription}
			/>
		{/if}
		{#each warnings as warning (warning)}
			<InlineBanner tone="warn" description={warning} />
		{/each}
		{#if draft.missing_required?.length}
			<InlineBanner
				tone="warn"
				title={captureCopy.draft.missingTitle}
				description={`? ${missingLabels.join(', ')}`}
			/>
		{/if}
		{#if error}
			<InlineBanner tone="danger" title={captureCopy.draft.errorTitle} description={error} />
		{/if}

		<div class="flex flex-col gap-2.5 pt-1">
			<Button
				variant="primary"
				size="l"
				full
				loading={loading}
				disabled={busy || stale}
				onclick={onConfirm}
			>
				{loading ? captureCopy.draft.saving : confirmLabel}
			</Button>
			<div class="grid grid-cols-2 gap-2.5">
				<Button variant="tonal-green" size="m" full disabled={busy || stale} onclick={() => onEdit?.(0)}>
					{editLabel}
				</Button>
				<Button variant="tonal-green" size="m" full disabled={busy} onclick={onCancel}>
					{cancelLabel}
				</Button>
			</div>
		</div>
	</div>
</article>
