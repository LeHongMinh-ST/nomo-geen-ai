<script lang="ts">
	import { untrack } from 'svelte';
	import BottomSheet from '#lib/components/BottomSheet.svelte';
	import Button from '#lib/components/Button.svelte';
	import Chip from '#lib/components/Chip.svelte';
	import DateTimePicker from '#lib/components/DateTimePicker.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import TextAreaField from '#lib/components/TextAreaField.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import { farmCopy } from '../constants';
	import type { HerdMovementType, HerdMovementValue } from '../types';

	interface Props {
		open?: boolean;
		herdName?: string;
		currentCount?: number;
		initial?: Partial<HerdMovementValue>;
		photoUrl?: string;
		recordedBy?: string;
		saving?: boolean;
		disabled?: boolean;
		error?: string;
		offline?: boolean;
		onPickPhoto?: () => void;
		onRemovePhoto?: () => void;
		onSubmit?: (value: HerdMovementValue) => void;
		onCancel?: () => void;
	}

	let {
		open = $bindable(false),
		herdName,
		currentCount,
		initial,
		photoUrl,
		recordedBy,
		saving = false,
		disabled = false,
		error,
		offline = false,
		onPickPhoto,
		onRemovePhoto,
		onSubmit,
		onCancel
	}: Props = $props();

	const copy = farmCopy.herd.movement;
	const typeOrder: HerdMovementType[] = ['add', 'death', 'cull', 'sell', 'slaughter'];

	let type = $state(untrack(() => initial?.type ?? ''));
	let count = $state(untrack(() => (initial?.count != null ? String(initial.count) : '')));
	let occurredAt = $state(untrack(() => initial?.occurredAt ?? ''));
	let note = $state(untrack(() => initial?.note ?? ''));
	let author = $state(untrack(() => initial?.recordedBy ?? recordedBy ?? ''));
	let errors = $state<{ type?: string; count?: string; occurredAt?: string }>({});

	const busy = $derived(disabled || saving);
	const countNumber = $derived(Number(count));
	const exceedsCurrent = $derived(
		currentCount !== undefined &&
			Boolean(type) &&
			type !== 'add' &&
			Number.isFinite(countNumber) &&
			countNumber > 0 &&
			countNumber > currentCount
	);
	const previewText = $derived.by(() => {
		if (currentCount === undefined || !type || !Number.isFinite(countNumber) || countNumber <= 0)
			return undefined;
		const delta = type === 'add' ? countNumber : -countNumber;
		const after = currentCount + delta;
		if (after < 0) return undefined;
		return copy.preview(currentCount, after);
	});

	$effect(() => {
		if (!open) return;
		untrack(() => {
			type = initial?.type ?? '';
			count = initial?.count != null ? String(initial.count) : '';
			occurredAt = initial?.occurredAt ?? '';
			note = initial?.note ?? '';
			author = initial?.recordedBy ?? recordedBy ?? '';
			errors = {};
		});
	});

	function close() {
		if (saving) return;
		open = false;
		onCancel?.();
	}

	function submit() {
		if (busy) return;
		const nextErrors: typeof errors = {};
		if (!type || !typeOrder.includes(type as HerdMovementType)) {
			nextErrors.type = copy.typeRequired;
		}
		if (!Number.isFinite(countNumber) || countNumber <= 0 || !Number.isInteger(countNumber)) {
			nextErrors.count = copy.countRequired;
		} else if (exceedsCurrent && currentCount !== undefined) {
			nextErrors.count = copy.countExceeds(currentCount);
		}
		if (!occurredAt) nextErrors.occurredAt = copy.occurredAtRequired;
		errors = nextErrors;
		if (Object.keys(nextErrors).length > 0) return;
		onSubmit?.({
			type: type as HerdMovementType,
			count: countNumber,
			occurredAt,
			recordedBy: author.trim() || undefined,
			note: note.trim() || undefined,
			photoUrl
		});
	}
</script>

<BottomSheet bind:open title={copy.title} description={copy.description}>
	<div class="mt-2 flex max-h-[72vh] flex-col gap-3 overflow-y-auto pr-0.5">
		{#if error}
			<InlineBanner tone="danger" title={copy.errorTitle} description={error} />
		{/if}
		{#if offline}
			<InlineBanner tone="warn" description={copy.offline} />
		{/if}

		<section class="flex flex-col gap-1 rounded-block border border-line-soft bg-surface-tint p-3">
			{#if herdName}
				<span class="text-16 font-medium text-ink">{herdName}</span>
			{/if}
			<span class="type-caption text-ink-2">{copy.currentCount(currentCount)}</span>
			<span class="flex items-start gap-1.5 type-caption text-ink-2">
				<Icon name="info" size={15} strokeWidth={1.75} class="mt-0.5 shrink-0 text-green-700" />
				{copy.noDirectEdit}
			</span>
			{#if previewText}
				<span class="text-14 font-medium text-ink">{previewText}</span>
			{/if}
			{#if exceedsCurrent && currentCount !== undefined}
				<span class="flex items-start gap-1.5 text-14 font-medium text-red-ink" role="alert">
					<Icon name="alert-circle" size={16} strokeWidth={2} class="mt-0.5 shrink-0" />
					{copy.countExceeds(currentCount)}
				</span>
			{/if}
		</section>

		<fieldset class="m-0 flex flex-col gap-1.5 border-0 p-0" aria-label={copy.typeLabel}>
			<legend class="text-15 font-medium text-ink">{copy.typeLabel}</legend>
			<div class="flex flex-wrap gap-2">
				{#each typeOrder as option (option)}
					<Chip
						variant="filter"
						selected={type === option}
						disabled={busy}
						onclick={() => {
							if (busy) return;
							type = option;
							if (errors.type) errors = { ...errors, type: undefined };
						}}
					>
						{copy.types[option]}
						<span class="ml-1 type-caption text-ink-2">{copy.typeSigns[option]}</span>
					</Chip>
				{/each}
			</div>
			{#if errors.type}
				<p class="m-0 flex items-center gap-1 type-caption text-red-ink" role="alert">
					<Icon name="alert-circle" size={16} strokeWidth={2} class="shrink-0" />
					{errors.type}
				</p>
			{/if}
		</fieldset>

		<TextField
			label={copy.countLabel}
			type="number"
			inputmode="numeric"
			min="1"
			step="1"
			placeholder={copy.countPlaceholder}
			bind:value={count}
			error={errors.count}
			disabled={busy}
			oninput={() => {
				if (errors.count) errors = { ...errors, count: undefined };
			}}
		/>

		<DateTimePicker
			label={copy.occurredAtLabel}
			mode="datetime"
			bind:value={occurredAt}
			placeholder={copy.occurredAtPlaceholder}
			error={errors.occurredAt}
			disabled={busy}
			onchange={() => {
				if (errors.occurredAt) errors = { ...errors, occurredAt: undefined };
			}}
		/>

		<TextField
			label={copy.recordedByLabel}
			bind:value={author}
			placeholder={copy.recordedByPlaceholder}
			disabled={busy}
		/>

		<TextAreaField
			label={copy.noteLabel}
			bind:value={note}
			placeholder={copy.notePlaceholder}
			rows={2}
			disabled={busy}
		/>

		<div class="flex flex-col gap-2">
			<span class="text-15 font-medium text-ink">{copy.photoTitle}</span>
			{#if photoUrl}
				<div class="flex items-start gap-3">
					<img
						src={photoUrl}
						alt={copy.photoAlt}
						class="h-24 w-32 rounded-thumb border border-divider object-cover"
					/>
					{#if onRemovePhoto}
						<Button variant="tonal-blue" size="m" disabled={busy} onclick={onRemovePhoto}>
							{copy.removePhoto}
						</Button>
					{/if}
				</div>
			{/if}
			{#if onPickPhoto}
				<Button variant="tonal-green" size="m" disabled={busy} onclick={onPickPhoto}>
					<Icon name="camera" size={18} strokeWidth={1.75} />
					{copy.addPhoto}
				</Button>
			{/if}
		</div>

		{#if onSubmit}
			<Button
				variant="primary"
				size="l"
				full
				loading={saving}
				disabled={busy}
				onclick={submit}
			>
				{saving ? copy.saving : copy.submit}
			</Button>
		{/if}
		{#if onCancel}
			<Button variant="tonal-green" size="m" full disabled={saving} onclick={close}>
				{copy.cancel}
			</Button>
		{/if}
	</div>
</BottomSheet>
