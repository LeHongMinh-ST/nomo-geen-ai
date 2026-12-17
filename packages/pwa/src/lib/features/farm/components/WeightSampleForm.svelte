<script lang="ts">
	import { untrack } from 'svelte';
	import Button from '#lib/components/Button.svelte';
	import DateTimePicker from '#lib/components/DateTimePicker.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import NumberUnitInput from '#lib/components/NumberUnitInput.svelte';
	import TextAreaField from '#lib/components/TextAreaField.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import { cn } from '#lib/utils/cn';
	import { farmCopy } from '../constants';
	import type { WeightSampleValue } from '../types';

	interface Props {
		initial?: Partial<WeightSampleValue>;
		loading?: boolean;
		saving?: boolean;
		disabled?: boolean;
		error?: string;
		offline?: boolean;
		onSubmit?: (value: WeightSampleValue) => void;
		onCancel?: () => void;
		class?: string;
	}

	let {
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

	const copy = farmCopy.herd.weight;
	const units = [
		{ value: 'kg', label: 'kg', factorToBase: 1 },
		{ value: 'g', label: 'g', factorToBase: 0.001 }
	];

	let sampleCount = $state(
		untrack(() => (initial?.sampleCount != null ? String(initial.sampleCount) : ''))
	);
	let weight = $state<number | null>(untrack(() => initial?.averageWeightKg ?? null));
	let weightUnit = $state('kg');
	let sampledAt = $state(untrack(() => initial?.sampledAt ?? ''));
	let note = $state(untrack(() => initial?.note ?? ''));
	let errors = $state<{ sampleCount?: string; weight?: string; sampledAt?: string }>({});

	const busy = $derived(disabled || loading || saving);

	function submit() {
		if (busy) return;
		const countNumber = Number(sampleCount);
		const nextErrors: typeof errors = {};
		if (
			!Number.isFinite(countNumber) ||
			countNumber <= 0 ||
			!Number.isInteger(countNumber)
		) {
			nextErrors.sampleCount = copy.sampleCountError;
		}
		if (weight === null || !Number.isFinite(weight) || weight <= 0) {
			nextErrors.weight = copy.weightError;
		}
		if (!sampledAt) nextErrors.sampledAt = copy.sampledAtError;
		errors = nextErrors;
		if (Object.keys(nextErrors).length > 0) return;
		const factor = units.find((unit) => unit.value === weightUnit)?.factorToBase ?? 1;
		const averageWeightKg = Math.round((weight ?? 0) * factor * 1000) / 1000;
		onSubmit?.({
			sampleCount: countNumber,
			averageWeightKg,
			sampledAt,
			note: note.trim() || undefined
		});
	}
</script>

<form
	class={cn(
		'flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4 text-ink',
		className
	)}
	aria-label={copy.title}
	novalidate
	onsubmit={(event) => {
		event.preventDefault();
		submit();
	}}
>
	<header class="flex flex-col gap-1">
		<h2 class="type-section m-0 text-ink">{copy.title}</h2>
		<p class="m-0 type-caption text-ink-2">{copy.description}</p>
	</header>

	{#if error}
		<InlineBanner tone="danger" title={copy.errorTitle} description={error} />
	{/if}
	{#if offline}
		<InlineBanner tone="warn" description={copy.offline} />
	{/if}

	<TextField
		label={copy.sampleCountLabel}
		type="number"
		inputmode="numeric"
		min="1"
		step="1"
		placeholder={copy.sampleCountPlaceholder}
		bind:value={sampleCount}
		error={errors.sampleCount}
		disabled={busy}
		oninput={() => {
			if (errors.sampleCount) errors = { ...errors, sampleCount: undefined };
		}}
	/>

	<NumberUnitInput
		label={copy.weightLabel}
		bind:value={weight}
		bind:unit={weightUnit}
		{units}
		baseUnit="kg"
		error={errors.weight}
		disabled={busy}
		min={0}
		step={0.1}
		onchange={() => {
			if (errors.weight) errors = { ...errors, weight: undefined };
		}}
	/>

	<DateTimePicker
		label={copy.sampledAtLabel}
		mode="datetime"
		bind:value={sampledAt}
		placeholder={copy.sampledAtPlaceholder}
		error={errors.sampledAt}
		disabled={busy}
		onchange={() => {
			if (errors.sampledAt) errors = { ...errors, sampledAt: undefined };
		}}
	/>

	<TextAreaField
		label={copy.noteLabel}
		bind:value={note}
		placeholder={copy.notePlaceholder}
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
				{saving ? copy.saving : copy.submit}
			</Button>
		{/if}
		{#if onCancel}
			<Button variant="tonal-green" size="m" full disabled={saving} onclick={onCancel}>
				{copy.cancel}
			</Button>
		{/if}
	</div>
</form>
