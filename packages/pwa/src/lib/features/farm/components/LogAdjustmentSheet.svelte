<script lang="ts">
	import { untrack } from 'svelte';
	import BottomSheet from '#lib/components/BottomSheet.svelte';
	import Button from '#lib/components/Button.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import TextAreaField from '#lib/components/TextAreaField.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import { farmCopy } from '../constants';
	import type { LogAdjustmentValue, LogEntry } from '../types';

	interface Props {
		open?: boolean;
		entry?: LogEntry | null;
		saving?: boolean;
		disabled?: boolean;
		error?: string;
		onSubmit?: (value: LogAdjustmentValue) => void;
		onCancel?: () => void;
	}

	let {
		open = $bindable(false),
		entry,
		saving = false,
		disabled = false,
		error,
		onSubmit,
		onCancel
	}: Props = $props();

	const copy = farmCopy.journal;
	let correctedValue = $state('');
	let reason = $state('');
	let note = $state('');
	let errors = $state<{ correctedValue?: string; reason?: string }>({});
	let syncedFor = $state<string | null | undefined>(undefined);

	const busy = $derived(disabled || saving);

	$effect(() => {
		const entryId = open ? (entry?.id ?? null) : null;
		if (!open) {
			syncedFor = undefined;
			return;
		}
		if (syncedFor === entryId) return;
		untrack(() => {
			correctedValue = entry?.detail ?? '';
			reason = '';
			note = '';
			errors = {};
		});
		syncedFor = entryId;
	});

	function close() {
		if (saving) return;
		open = false;
		onCancel?.();
	}

	function submit() {
		if (busy || !entry) return;
		const nextErrors: typeof errors = {};
		const trimmedValue = correctedValue.trim();
		const trimmedReason = reason.trim();
		if (!trimmedValue) nextErrors.correctedValue = copy.correctedValueRequired;
		if (!trimmedReason) nextErrors.reason = copy.reasonRequired;
		errors = nextErrors;
		if (Object.keys(nextErrors).length > 0) return;
		onSubmit?.({
			entryId: entry.id,
			correctedValue: trimmedValue,
			reason: trimmedReason,
			note: note.trim() || undefined
		});
	}
</script>

<BottomSheet
	bind:open
	title={copy.adjustSheetTitle}
	description={copy.adjustSheetDescription}
>
	<div class="mt-2 flex max-h-[68vh] flex-col gap-3 overflow-y-auto pr-0.5">
		{#if error}
			<InlineBanner tone="danger" title={copy.adjustErrorTitle} description={error} />
		{/if}

		{#if !entry}
			<p class="m-0 rounded-block border border-card-border-soft bg-surface-tint p-3 type-body text-ink-2">
				{copy.adjustEmpty}
			</p>
		{:else}
			<section
				class="flex flex-col gap-1 rounded-block border border-line-soft bg-surface-tint p-3"
				aria-label={copy.originalLabel}
			>
				<span class="type-caption font-semibold text-ink-2">{copy.originalLabel}</span>
				<span class="text-16 font-medium text-ink">{entry.title}</span>
				{#if entry.targetName}
					<span class="type-caption text-ink-2">{entry.targetName}</span>
				{/if}
				{#if entry.detail}
					<span class="type-body text-ink-2">{entry.detail}</span>
				{/if}
				<span class="type-caption text-ink-2">{entry.occurredAtLabel}</span>
			</section>
			<p class="m-34 type-caption text-ink-2">{copy.adjustHint}</p>

			<TextField
				label={copy.correctedValue}
				bind:value={correctedValue}
				placeholder={copy.correctedValuePlaceholder}
				required
				error={errors.correctedValue}
				disabled={busy}
				oninput={() => {
					if (errors.correctedValue) errors = { ...errors, correctedValue: undefined };
				}}
			/>
			<TextField
				label={copy.reasonLabel}
				bind:value={reason}
				placeholder={copy.reasonPlaceholder}
				required
				error={errors.reason}
				disabled={busy}
				oninput={() => {
					if (errors.reason) errors = { ...errors, reason: undefined };
				}}
			/>
			<TextAreaField
				label={copy.adjustNote}
				bind:value={note}
				rows={2}
				disabled={busy}
			/>

			<Button
				variant="primary"
				size="l"
				full
				loading={saving}
				disabled={busy}
				onclick={submit}
			>
				{saving ? copy.saveAdjustmentSaving : copy.saveAdjustment}
			</Button>
		{/if}

		<Button variant="tonal-green" size="m" full disabled={saving} onclick={close}>
			{farmCopy.common.cancel}
		</Button>
	</div>
</BottomSheet>
