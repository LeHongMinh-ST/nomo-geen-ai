<script lang="ts">
	import { untrack } from 'svelte';
	import Button from '#lib/components/Button.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import SegmentedTabs from '#lib/components/SegmentedTabs.svelte';
	import SelectCombobox from '#lib/components/SelectCombobox.svelte';
	import Switch from '#lib/components/Switch.svelte';
	import TextAreaField from '#lib/components/TextAreaField.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import { cn } from '#lib/utils/cn';
	import { farmCopy } from '../constants';
	import type { ReminderFormValue, ReminderKind, ReminderRepeat } from '../types';

	interface Props {
		recordId?: string;
		initial?: Partial<ReminderFormValue>;
		loading?: boolean;
		saving?: boolean;
		disabled?: boolean;
		error?: string;
		offline?: boolean;
		onSubmit?: (value: ReminderFormValue) => void;
		onCancel?: () => void;
		class?: string;
	}

	let {
		recordId,
		initial,
		loading = false,
		saving = false,
		disabled = false,
		error,
		offline = false,
		onSubmit,
		onCancel,
		class: className = ''
	}: Props = $props();

	const copy = farmCopy.reminders;
	const kindItems = [
		{ value: 'template', label: copy.templateKind },
		{ value: 'free', label: copy.freeKind }
	];
	const repeatOptions = copy.repeatOptions.map((option) => ({
		value: option.value,
		label: option.label
	}));
	const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

	let title = $state(untrack(() => initial?.title ?? ''));
	let targetName = $state(untrack(() => initial?.targetName ?? ''));
	let kind = $state(untrack(() => initial?.kind ?? 'free'));
	let repeat = $state(untrack(() => initial?.repeat ?? 'none'));
	let time = $state(untrack(() => initial?.time ?? ''));
	let skipWhenRain = $state(untrack(() => initial?.skipWhenRain ?? false));
	let remindHousehold = $state(untrack(() => initial?.remindHousehold ?? false));
	let note = $state(untrack(() => initial?.note ?? ''));
	let errors = $state<{ title?: string; time?: string }>({});
	let activeRecordId = untrack(() => recordId);

	$effect(() => {
		if (recordId === activeRecordId) return;
		activeRecordId = recordId;
		untrack(() => {
			title = initial?.title ?? '';
			targetName = initial?.targetName ?? '';
			kind = initial?.kind ?? 'free';
			repeat = initial?.repeat ?? 'none';
			time = initial?.time ?? '';
			skipWhenRain = initial?.skipWhenRain ?? false;
			remindHousehold = initial?.remindHousehold ?? false;
			note = initial?.note ?? '';
			errors = {};
		});
	});

	const busy = $derived(disabled || loading || saving);
	const kindHint = $derived(
		kind === 'template' ? copy.formKindHintTemplate : copy.formKindHintFree
	);

	function submit() {
		if (busy) return;
		const nextErrors: typeof errors = {};
		const trimmedTitle = title.trim();
		const trimmedTime = time.trim();
		if (!trimmedTitle) nextErrors.title = copy.formTitleRequired;
		if (!timePattern.test(trimmedTime)) nextErrors.time = copy.formTimeError;
		errors = nextErrors;
		if (Object.keys(nextErrors).length > 0) return;
		onSubmit?.({
			title: trimmedTitle,
			targetName: targetName.trim() || undefined,
			kind: kind as ReminderKind,
			repeat: repeat as ReminderRepeat,
			time: trimmedTime,
			skipWhenRain,
			remindHousehold,
			note: note.trim() || undefined
		});
	}
</script>

<form
	class={cn(
		'flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4 text-ink',
		className
	)}
	aria-label={copy.formTitle}
	novalidate
	onsubmit={(event) => {
		event.preventDefault();
		submit();
	}}
>
	<header class="flex flex-col gap-1">
		<h2 class="type-section m-0 text-ink">{copy.formTitle}</h2>
		<p class="m-0 type-caption text-ink-2">{copy.formSubtitle}</p>
	</header>

	{#if error}
		<InlineBanner tone="danger" description={error} />
	{/if}
	{#if offline}
		<InlineBanner tone="warn" description={copy.formOffline} />
	{/if}

	<TextField
		label={copy.formTitleLabel}
		bind:value={title}
		placeholder={copy.formTitlePlaceholder}
		required
		error={errors.title}
		disabled={busy}
		oninput={() => {
			if (errors.title) errors = { ...errors, title: undefined };
		}}
	/>

	<TextField
		label={copy.formTargetLabel}
		bind:value={targetName}
		placeholder={copy.formTargetPlaceholder}
		disabled={busy}
	/>

	<div class="flex flex-col gap-1.5">
		<span class="text-15 font-medium text-ink">{copy.formKindLabel}</span>
		<SegmentedTabs
			items={kindItems}
			bind:value={kind}
			ariaLabel={copy.formKindLabel}
		/>
		<p class="m-0 type-caption text-ink-2">{kindHint}</p>
	</div>

	<SelectCombobox
		label={copy.formRepeatLabel}
		options={repeatOptions}
		bind:value={repeat}
		searchable={false}
		disabled={busy}
	/>

	<TextField
		label={copy.formTimeLabel}
		bind:value={time}
		placeholder={copy.formTimePlaceholder}
		hint={copy.formTimeHint}
		error={errors.time}
		required
		disabled={busy}
		inputmode="numeric"
		maxlength={5}
		autocomplete="off"
		oninput={() => {
			if (errors.time) errors = { ...errors, time: undefined };
		}}
	/>

	<div class="flex flex-col gap-1">
		<Switch
			label={copy.skipWhenRain}
			description={copy.skipWhenRainHint}
			bind:checked={skipWhenRain}
			disabled={busy}
		/>
	</div>

	<Switch
		label={copy.formHouseholdLabel}
		description={copy.formHouseholdHint}
		bind:checked={remindHousehold}
		disabled={busy}
	/>

	<TextAreaField
		label={copy.formNoteLabel}
		bind:value={note}
		placeholder={copy.formNotePlaceholder}
		rows={2}
		disabled={busy}
	/>

	<div class="flex flex-col gap-2">
		{#if onSubmit}
			<Button
				type="submit"
				variant="primary"
				size="l"
				full
				loading={saving}
				disabled={busy}
			>
				{saving ? copy.formSaving : copy.formSubmit}
			</Button>
		{/if}
		{#if onCancel}
			<Button variant="tonal-green" size="m" full disabled={saving} onclick={onCancel}>
				{copy.formCancel}
			</Button>
		{/if}
	</div>
</form>
