<script lang="ts">
	import { untrack } from 'svelte';
	import BottomSheet from '#lib/components/BottomSheet.svelte';
	import Button from '#lib/components/Button.svelte';
	import DateTimePicker from '#lib/components/DateTimePicker.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import TextAreaField from '#lib/components/TextAreaField.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import { farmCopy } from '../constants';
	import type { VaccinationItem, VaccinationRecordValue } from '../types';

	interface Props {
		open?: boolean;
		item?: VaccinationItem | null;
		initial?: Partial<VaccinationRecordValue>;
		saving?: boolean;
		disabled?: boolean;
		error?: string;
		offline?: boolean;
		onSubmit?: (value: VaccinationRecordValue) => void;
		onCancel?: () => void;
	}

	let {
		open = $bindable(false),
		item,
		initial,
		saving = false,
		disabled = false,
		error,
		offline = false,
		onSubmit,
		onCancel
	}: Props = $props();

	const copy = farmCopy.herd.vaccine;
	let vaccineName = $state('');
	let method = $state('');
	let doseLabel = $state('');
	let vaccinatedAt = $state('');
	let recordedBy = $state('');
	let note = $state('');
	let errors = $state<{ vaccineName?: string; vaccinatedAt?: string }>({});
	let syncedFor = $state<string | null | undefined>(undefined);

	const busy = $derived(disabled || saving);

	$effect(() => {
		const itemId = open ? (item?.id ?? null) : null;
		if (!open) {
			syncedFor = undefined;
			return;
		}
		if (syncedFor === itemId) return;
		untrack(() => {
			vaccineName = initial?.vaccineName ?? item?.name ?? '';
			method = initial?.method ?? item?.method ?? '';
			doseLabel = initial?.doseLabel ?? item?.doseLabel ?? '';
			vaccinatedAt = initial?.vaccinatedAt ?? '';
			recordedBy = initial?.recordedBy ?? '';
			note = initial?.note ?? '';
			errors = {};
		});
		syncedFor = itemId;
	});

	function close() {
		if (saving) return;
		open = false;
		onCancel?.();
	}

	function submit() {
		if (busy) return;
		const nextErrors: typeof errors = {};
		const trimmedName = vaccineName.trim();
		if (!trimmedName) nextErrors.vaccineName = copy.vaccineNameRequired;
		if (!vaccinatedAt) nextErrors.vaccinatedAt = copy.vaccinatedAtRequired;
		errors = nextErrors;
		if (Object.keys(nextErrors).length > 0) return;
		onSubmit?.({
			itemId: item?.id,
			vaccineName: trimmedName,
			method: method.trim() || undefined,
			doseLabel: doseLabel.trim() || undefined,
			vaccinatedAt,
			recordedBy: recordedBy.trim() || undefined,
			note: note.trim() || undefined
		});
	}
</script>

<BottomSheet
	bind:open
	title={copy.recordSheetTitle}
	description={copy.recordSheetDescription}
>
	<div class="mt-2 flex max-h-[72vh] flex-col gap-3 overflow-y-auto pr-0.5">
		{#if error}
			<InlineBanner tone="danger" title={copy.recordErrorTitle} description={error} />
		{/if}
		{#if offline}
			<InlineBanner tone="warn" description={copy.offline} />
		{/if}

		{#if item}
			<section class="flex flex-col gap-1 rounded-block border border-line-soft bg-surface-tint p-3">
				<span class="text-16 font-medium text-ink">{item.name}</span>
				{#if item.method || item.doseLabel}
					<span class="type-caption text-ink-2">
						{[item.method, item.doseLabel].filter(Boolean).join(' · ')}
					</span>
				{/if}
				{#if item.dueDateLabel || item.dueDayLabel}
					<span class="type-caption text-ink-2">
						{copy.dueLabel}: {item.dueDayLabel ?? item.dueDateLabel}
					</span>
				{/if}
				{#if item.note}
					<span class="type-caption text-ink-2">{item.note}</span>
				{/if}
			</section>
		{/if}

		<TextField
			label={copy.vaccineName}
			bind:value={vaccineName}
			placeholder={copy.vaccineNamePlaceholder}
			required
			error={errors.vaccineName}
			disabled={busy}
			oninput={() => {
				if (errors.vaccineName) errors = { ...errors, vaccineName: undefined };
			}}
		/>
		<TextField
			label={copy.method}
			bind:value={method}
			placeholder={copy.methodPlaceholder}
			disabled={busy}
		/>
		<TextField
			label={copy.dose}
			bind:value={doseLabel}
			placeholder={copy.dosePlaceholder}
			disabled={busy}
		/>
		<DateTimePicker
			label={copy.vaccinatedAt}
			mode="datetime"
			bind:value={vaccinatedAt}
			error={errors.vaccinatedAt}
			disabled={busy}
			onchange={() => {
				if (errors.vaccinatedAt) errors = { ...errors, vaccinatedAt: undefined };
			}}
		/>
		<TextField
			label={copy.recordedBy}
			bind:value={recordedBy}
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

		<p class="m-0 flex items-start gap-1.5 type-caption text-ink-2">
			<Icon name="info" size={15} strokeWidth={1.75} class="mt-0.5 shrink-0 text-green-700" />
			{copy.noteTemplate}
		</p>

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
		<Button variant="tonal-green" size="m" full disabled={saving} onclick={close}>
			{copy.cancel}
		</Button>
	</div>
</BottomSheet>
