<script lang="ts">
	import { untrack } from 'svelte';
	import Button from '#lib/components/Button.svelte';
	import DateTimePicker from '#lib/components/DateTimePicker.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import NumberUnitInput from '#lib/components/NumberUnitInput.svelte';
	import TextAreaField from '#lib/components/TextAreaField.svelte';
	import type { SafetyStatus } from '#lib/features/safety';
	import { SafetyStatusBadge } from '#lib/features/safety';
	import { cn } from '#lib/utils/cn';
	import { farmCopy } from '../constants';
	import type { EggCollectionValue } from '../types';

	interface Props {
		safetyStatus: SafetyStatus;
		withdrawalUntilLabel?: string;
		initial?: Partial<EggCollectionValue>;
		loading?: boolean;
		saving?: boolean;
		disabled?: boolean;
		error?: string;
		offline?: boolean;
		onSubmit?: (value: EggCollectionValue) => void;
		onCancel?: () => void;
		class?: string;
	}

	let {
		safetyStatus,
		withdrawalUntilLabel,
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

	const copy = farmCopy.herd.egg;
	const units = [{ value: 'quả', label: 'quả', factorToBase: 1 }];

	let count = $state<number | null>(untrack(() => initial?.count ?? null));
	let unit = $state('quả');
	let collectedAt = $state(untrack(() => initial?.collectedAt ?? ''));
	let note = $state(untrack(() => initial?.note ?? ''));
	let errors = $state<{ count?: string; collectedAt?: string }>({});

	const busy = $derived(disabled || loading || saving);
	const flaggedForDiscard = $derived(
		safetyStatus === 'forbidden' || safetyStatus === 'waiting'
	);

	function submit() {
		if (busy) return;
		const nextErrors: typeof errors = {};
		if (count === null || !Number.isFinite(count) || count <= 0 || !Number.isInteger(count)) {
			nextErrors.count = copy.countError;
		}
		if (!collectedAt) nextErrors.collectedAt = copy.collectedAtError;
		errors = nextErrors;
		if (Object.keys(nextErrors).length > 0) return;
		onSubmit?.({
			count: count ?? 0,
			collectedAt,
			note: note.trim() || undefined,
			flaggedForDiscard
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

	<section class="flex flex-col gap-2 rounded-block border border-line-soft bg-surface-tint p-3">
		<div class="flex flex-wrap items-center gap-2">
			<SafetyStatusBadge
				status={safetyStatus}
				label={flaggedForDiscard ? copy.discardFlag : undefined}
			/>
			{#if withdrawalUntilLabel}
				<span class="type-caption text-ink-2">
					{copy.withdrawalUntil(withdrawalUntilLabel)}
				</span>
			{/if}
		</div>
		{#if flaggedForDiscard}
			<InlineBanner tone="danger" title={copy.discardFlag} description={copy.discardHint} />
		{:else}
			<p class="m-0 type-caption text-ink-2">{copy.safeHint}</p>
		{/if}
	</section>

	<NumberUnitInput
		label={copy.countLabel}
		bind:value={count}
		bind:unit={unit}
		{units}
		baseUnit="quả"
		placeholder={copy.countPlaceholder}
		error={errors.count}
		disabled={busy}
		min={0}
		showNormalized={false}
		onchange={() => {
			if (errors.count) errors = { ...errors, count: undefined };
		}}
	/>

	<DateTimePicker
		label={copy.collectedAtLabel}
		mode="datetime"
		bind:value={collectedAt}
		placeholder={copy.collectedAtPlaceholder}
		error={errors.collectedAt}
		disabled={busy}
		onchange={() => {
			if (errors.collectedAt) errors = { ...errors, collectedAt: undefined };
		}}
	/>

	<TextAreaField
		label={copy.noteLabel}
		bind:value={note}
		placeholder={copy.notePlaceholder}
		rows={2}
		disabled={busy}
	/>

	<p class="m-0 type-caption text-ink-2">{copy.statusFromParent}</p>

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
