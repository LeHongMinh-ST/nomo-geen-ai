<script lang="ts">
	import { untrack } from 'svelte';
	import type { UnitOption } from '#lib/components';
	import Button from '#lib/components/Button.svelte';
	import Chip from '#lib/components/Chip.svelte';
	import DateTimePicker from '#lib/components/DateTimePicker.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import NumberUnitInput from '#lib/components/NumberUnitInput.svelte';
	import Switch from '#lib/components/Switch.svelte';
	import TextAreaField from '#lib/components/TextAreaField.svelte';
	import { cn } from '#lib/utils/cn';
	import { defaultHarvestUnits, safetyCopy } from '../constants';
	import type {
		HarvestFormValue,
		HarvestPurpose,
		HarvestQuality,
		HarvestSyncState
	} from '../types';

	interface Props {
		initial?: Partial<HarvestFormValue>;
		units?: UnitOption[];
		allowContinuous?: boolean;
		/** Offers to end the season together with this harvest. */
		allowFinished?: boolean;
		targetName?: string;
		photoUrl?: string;
		uploadingPhoto?: boolean;
		loading?: boolean;
		disabled?: boolean;
		error?: string;
		offline?: boolean;
		syncState?: HarvestSyncState;
		onPickPhoto?: () => void;
		onRemovePhoto?: () => void;
		onRetrySync?: () => void;
		onsubmit?: (value: HarvestFormValue) => void;
		oncancel?: () => void;
		class?: string;
	}

	let {
		initial,
		units = defaultHarvestUnits,
		allowContinuous = false,
		allowFinished = false,
		targetName,
		photoUrl,
		uploadingPhoto = false,
		loading = false,
		disabled = false,
		error,
		offline = false,
		syncState = 'synced',
		onPickPhoto,
		onRemovePhoto,
		onRetrySync,
		onsubmit,
		oncancel,
		class: className = ''
	}: Props = $props();

	let quantity = $state<number | null>(untrack(() => initial?.quantity ?? null));
	let unit = $state(untrack(() => initial?.unit ?? units[0]?.value ?? 'kg'));
	let harvestedAt = $state(untrack(() => initial?.harvestedAt ?? ''));
	let quality = $state<HarvestQuality | undefined>(untrack(() => initial?.quality));
	let purpose = $state<HarvestPurpose | undefined>(untrack(() => initial?.purpose));
	let continuous = $state(untrack(() => initial?.continuous ?? false));
	let finished = $state(untrack(() => initial?.finished ?? false));
	let note = $state(untrack(() => initial?.note ?? ''));
	let errors = $state<{
		quantity?: string;
		harvestedAt?: string;
		quality?: string;
		purpose?: string;
	}>({});

	const busy = $derived(loading || uploadingPhoto);
	const showPendingBanner = $derived(offline || syncState === 'pending');

	function clearError(key: keyof typeof errors) {
		if (!errors[key]) return;
		errors = { ...errors, [key]: undefined };
	}

	function submit() {
		if (loading || disabled || uploadingPhoto) return;
		const nextErrors: typeof errors = {};
		if (quantity == null || !Number.isFinite(quantity) || quantity <= 0) {
			nextErrors.quantity = safetyCopy.harvest.quantityError;
		}
		if (!harvestedAt) nextErrors.harvestedAt = safetyCopy.harvest.dateError;
		if (!quality) nextErrors.quality = safetyCopy.harvest.qualityError;
		if (!purpose) nextErrors.purpose = safetyCopy.harvest.purposeError;
		errors = nextErrors;
		if (Object.keys(nextErrors).length > 0) return;
		onsubmit?.({
			quantity,
			unit: unit || units[0]?.value || '',
			harvestedAt,
			photoUrl,
			quality,
			purpose,
			continuous,
			...(allowFinished ? { finished } : {}),
			note: note.trim() || undefined
		});
	}
</script>

<form
	class={cn('flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4 text-ink', className)}
	aria-label={safetyCopy.harvest.title}
	onsubmit={(event) => {
		event.preventDefault();
		submit();
	}}
>
	<header class="flex flex-col gap-1">
		<h2 class="type-section m-0 text-ink">{safetyCopy.harvest.title}</h2>
		<p class="m-0 type-caption text-ink-2">{safetyCopy.harvest.subtitle}</p>
		{#if targetName}
			<p class="m-0 text-15 font-medium text-ink">{targetName}</p>
		{/if}
	</header>

	{#if error}
		<InlineBanner tone="danger" description={error} />
	{/if}
	{#if showPendingBanner}
		<InlineBanner
			tone="warn"
			description={syncState === 'pending' && !offline ? safetyCopy.harvest.syncing : safetyCopy.harvest.offlinePending}
		/>
	{/if}
	{#if syncState === 'failed'}
		<InlineBanner
			tone="danger"
			description={safetyCopy.harvest.syncFailed}
			actionLabel={onRetrySync ? safetyCopy.harvest.syncRetry : undefined}
			onAction={onRetrySync}
		/>
	{/if}

	<NumberUnitInput
		label={safetyCopy.harvest.quantity}
		bind:value={quantity}
		bind:unit
		{units}
		placeholder={safetyCopy.harvest.quantityPlaceholder}
		error={errors.quantity}
		disabled={disabled || loading}
		showNormalized={false}
		onchange={() => clearError('quantity')}
	/>

	<DateTimePicker
		label={safetyCopy.harvest.date}
		mode="datetime"
		bind:value={harvestedAt}
		placeholder={safetyCopy.harvest.datePlaceholder}
		error={errors.harvestedAt}
		disabled={disabled || loading}
		onchange={() => clearError('harvestedAt')}
	/>

	{#if photoUrl || onPickPhoto}
	<div class="flex flex-col gap-2">
		<span class="text-15 font-medium text-ink">{safetyCopy.harvest.photoTitle}</span>
		{#if photoUrl}
			<div class="flex items-start gap-3">
				<img
					src={photoUrl}
					alt={safetyCopy.harvest.photoAlt}
					class="h-24 w-32 rounded-thumb border border-divider object-cover"
				/>
				{#if onRemovePhoto}
					<Button variant="tonal-blue" size="m" disabled={disabled || loading} onclick={onRemovePhoto}>
						{safetyCopy.harvest.removePhoto}
					</Button>
				{/if}
			</div>
		{/if}
		{#if onPickPhoto}
			<Button
				variant="tonal-green"
				size="m"
				disabled={disabled || loading}
				loading={uploadingPhoto}
				onclick={onPickPhoto}
			>
				<Icon name="camera" size={18} strokeWidth={1.75} />
				{uploadingPhoto ? safetyCopy.harvest.uploadingPhoto : safetyCopy.harvest.addPhoto}
			</Button>
		{/if}
	</div>
	{/if}

	<div class="flex flex-col gap-2">
		<span class="text-15 font-medium text-ink">{safetyCopy.harvest.qualityTitle}</span>
		<fieldset class="m-0 flex flex-wrap gap-2 border-0 p-0" aria-label={safetyCopy.harvest.qualityTitle}>
			{#each safetyCopy.harvest.qualityOptions as option (option.value)}
				<Chip
					variant="filter"
					selected={quality === option.value}
					disabled={disabled || loading}
					onclick={() => {
						quality = option.value as HarvestQuality;
						clearError('quality');
					}}
				>
					{option.label}
				</Chip>
			{/each}
		</fieldset>
		{#if errors.quality}
			<p class="m-0 flex items-center gap-1 type-caption text-red-ink" role="alert">
				<Icon name="alert-circle" size={16} strokeWidth={2} class="shrink-0" />
				{errors.quality}
			</p>
		{/if}
	</div>

	<div class="flex flex-col gap-2">
		<span class="text-15 font-medium text-ink">{safetyCopy.harvest.purposeTitle}</span>
		<fieldset class="m-0 flex flex-wrap gap-2 border-0 p-0" aria-label={safetyCopy.harvest.purposeTitle}>
			{#each safetyCopy.harvest.purposeOptions as option (option.value)}
				<Chip
					variant="filter"
					selected={purpose === option.value}
					disabled={disabled || loading}
					onclick={() => {
						purpose = option.value as HarvestPurpose;
						clearError('purpose');
					}}
				>
					{option.label}
				</Chip>
			{/each}
		</fieldset>
		{#if errors.purpose}
			<p class="m-0 flex items-center gap-1 type-caption text-red-ink" role="alert">
				<Icon name="alert-circle" size={16} strokeWidth={2} class="shrink-0" />
				{errors.purpose}
			</p>
		{/if}
	</div>

	{#if allowContinuous}
		<Switch
			label={safetyCopy.harvest.continuousLabel}
			description={safetyCopy.harvest.continuousHint}
			bind:checked={continuous}
			disabled={disabled || loading}
		/>
	{/if}

	{#if allowFinished}
		<Switch
			label={safetyCopy.harvest.finishedLabel}
			description={safetyCopy.harvest.finishedHint}
			bind:checked={finished}
			disabled={disabled || loading}
		/>
	{/if}

	<TextAreaField
		label={safetyCopy.harvest.noteLabel}
		placeholder={safetyCopy.harvest.notePlaceholder}
		bind:value={note}
		disabled={disabled || loading}
		rows={2}
	/>

	<div class="flex flex-col gap-2">
		{#if onsubmit}
			<Button
				type="submit"
				variant="primary"
				size="l"
				full
				loading={loading}
				disabled={disabled || uploadingPhoto}
			>
				{loading ? safetyCopy.harvest.saving : safetyCopy.harvest.submit}
			</Button>
		{/if}
		{#if oncancel}
			<Button variant="tonal-green" size="m" full disabled={busy} onclick={oncancel}>
				{safetyCopy.harvest.cancel}
			</Button>
		{/if}
	</div>
</form>
