<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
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
		contextLabel?: string;
		/** Short state tag under the title, e.g. "Chưa lưu". */
		badge?: string;
		/** Reassurance shown right above the save button. */
		saveHint?: string;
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
		badge,
		saveHint,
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
	// How the user gave the information, said once for the whole card.
	const sources = $derived([
		...new Set(
			rows.flatMap((row) =>
				row.fieldLines.flatMap(({ provenance }) =>
					provenance && !['default', 'context', 'user_skip'].includes(provenance.source)
						? [captureCopy.provenance.sources[provenance.source] ?? '']
						: []
				)
			)
		)
	].filter(Boolean));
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
	<header class="flex items-center gap-3 border-b border-line-soft bg-mint-50 px-4 py-2.5">
		<div class="flex min-w-0 flex-1 flex-col items-start gap-0.5">
			<h2 class="type-card-title m-0 text-ink">{title}</h2>
			{#if badge || sources.length}
				<div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 type-caption text-ink-2">
					{#if badge}
						<Badge compact tone="warn" icon={null}>{badge}</Badge>
					{/if}
					{#each sources as source (source)}
						<span>{source}</span>
					{/each}
				</div>
			{/if}
			{#if contextLabel}
				<p class="m-0 type-caption text-ink-2">{contextLabel}</p>
			{/if}
		</div>
		{#if onReadAloud}
			<Button
				variant={readAloudSpeaking ? 'primary' : 'tonal-green'}
				size="m"
				disabled={busy || readAloudDisabled}
				aria-label={readAloudSpeaking
					? captureCopy.draft.readAloudStopAria
					: captureCopy.draft.readAloudAria}
				aria-pressed={readAloudSpeaking}
				onclick={onReadAloud}
			>
				<Icon name={readAloudSpeaking ? 'x' : 'loa'} size={18} strokeWidth={1.85} />
				{readAloudSpeaking ? captureCopy.draft.readAloudStop : captureCopy.draft.readAloud}
			</Button>
		{/if}
	</header>

	<div class="flex flex-col gap-3 px-4 pb-3">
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
			<div class="flex flex-col divide-y divide-line-soft">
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
		{:else if draft.schedule_preview && draft.bundle.some((item) => item.operation !== 'update')}
			<!-- Only when a schedule was looked up and came back empty. -->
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

		<div class="flex flex-col gap-2.5 border-t border-line-soft pt-3">
			{#if saveHint}
				<p class="m-0 text-center type-caption text-ink-2">{saveHint}</p>
			{/if}
			<div class="flex flex-wrap gap-2">
				<Button
					variant="tonal-green"
					size="dialog"
					class="border-transparent bg-transparent px-4 text-ink-2"
					disabled={busy}
					onclick={onCancel}
				>
					{cancelLabel}
				</Button>
				<Button
					variant="tonal-green"
					size="dialog"
					class="px-4"
					disabled={busy || stale}
					onclick={() => onEdit?.(0)}
				>
					{editLabel}
				</Button>
				<Button
					variant="primary"
					size="dialog"
					class="flex-1 px-4"
					{loading}
					disabled={busy || stale}
					onclick={onConfirm}
				>
					{loading ? captureCopy.draft.saving : confirmLabel}
				</Button>
			</div>
		</div>
	</div>
</article>
