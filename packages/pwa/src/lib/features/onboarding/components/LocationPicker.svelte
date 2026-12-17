<script lang="ts">
	import {
		Button,
		Icon,
		InlineBanner,
		SelectCombobox,
		type SelectOption
	} from '#lib/components';
	import { cn } from '#lib/utils/cn';
	import { onboardingFlowCopy } from '../constants';
	import { formatCoordinate } from '../geo';
	import type { GpsState } from '../types';

	interface Props {
		provinces: SelectOption[];
		communes: SelectOption[];
		provinceValue?: string;
		communeValue?: string;
		gpsState?: GpsState;
		latitude?: number | null;
		longitude?: number | null;
		regionLabel?: string;
		climateNote?: string;
		provinceError?: string;
		communeError?: string;
		loading?: boolean;
		error?: string;
		disabled?: boolean;
		class?: string;
		onProvinceChange?: (value: string) => void;
		onCommuneChange?: (value: string) => void;
		onRequestGps?: () => void;
		onRegionOverride?: () => void;
	}

	let {
		provinces,
		communes,
		provinceValue = $bindable(''),
		communeValue = $bindable(''),
		gpsState = 'idle',
		latitude = null,
		longitude = null,
		regionLabel,
		climateNote,
		provinceError,
		communeError,
		loading = false,
		error,
		disabled = false,
		class: className = '',
		onProvinceChange,
		onCommuneChange,
		onRequestGps,
		onRegionOverride
	}: Props = $props();

	const copy = onboardingFlowCopy.location;

	const roundedLat = $derived(formatCoordinate(latitude));
	const roundedLng = $derived(formatCoordinate(longitude));
	const hasRoundedCoordinates = $derived(Boolean(roundedLat && roundedLng));
	const requesting = $derived(gpsState === 'requesting' || loading);
	const gpsMessage = $derived.by(() => {
		if (gpsState === 'denied') return copy.gpsDenied;
		if (gpsState === 'error') return copy.gpsError;
		if (gpsState === 'unsupported') return copy.gpsUnsupported;
		return '';
	});
	const canRetryGps = $derived(
		(gpsState === 'denied' || gpsState === 'error') && Boolean(onRequestGps)
	);

	function handleProvince(value: string) {
		provinceValue = value;
		communeValue = '';
		onProvinceChange?.(value);
		onCommuneChange?.('');
	}

	function handleCommune(value: string) {
		communeValue = value;
		onCommuneChange?.(value);
	}
</script>

<section class={cn('flex flex-col gap-4', className)} aria-label={copy.title}>
	<div class="flex flex-col gap-1">
		<h2 class="type-section m-0 text-ink">{copy.title}</h2>
		<p class="m-0 type-caption text-ink-2">{copy.subtitle}</p>
	</div>

	{#if error}
		<InlineBanner tone="danger" description={error} />
	{/if}

	<SelectCombobox
		label={copy.provinceLabel}
		options={provinces}
		value={provinceValue}
		placeholder={copy.provincePlaceholder}
		error={provinceError}
		disabled={disabled || loading}
		onchange={handleProvince}
	/>
	<SelectCombobox
		label={copy.communeLabel}
		options={communes}
		value={communeValue}
		placeholder={copy.communePlaceholder}
		error={communeError}
		disabled={disabled || loading || !provinceValue}
		onchange={handleCommune}
	/>

	<div class="flex flex-col gap-2 rounded-block border border-card-border-soft bg-surface-tint p-3">
		<Button
			variant="tonal-blue"
			size="m"
			disabled={disabled || requesting || !onRequestGps}
			loading={requesting}
			onclick={() => !disabled && !requesting && onRequestGps?.()}
		>
			<Icon name="vi-tri" size={18} strokeWidth={1.75} />
			{requesting ? copy.requestingGps : copy.useGps}
		</Button>
		<p class="m-0 type-caption text-ink-2">{copy.gpsNote}</p>
		{#if gpsState === 'granted' && hasRoundedCoordinates}
			<p class="m-0 flex items-center gap-1.5 type-caption text-green-700" role="status">
				<Icon name="check" size={16} strokeWidth={2} class="shrink-0" />
				{copy.gpsGranted}
			</p>
			<p class="m-0 type-caption font-medium text-ink">
				{copy.roundedLabel(roundedLat, roundedLng)}
			</p>
		{/if}
	</div>

	{#if gpsMessage}
		<InlineBanner
			tone="warn"
			description={gpsMessage}
			actionLabel={canRetryGps ? copy.retryGps : undefined}
			onAction={onRequestGps}
		/>
	{/if}

	{#if regionLabel}
		<div class="flex flex-col gap-1 rounded-block border border-mint-200 bg-mint-50 p-3">
			<p class="m-0 text-15 font-medium text-green-700">{copy.regionLabel(regionLabel)}</p>
			{#if climateNote}
				<p class="m-0 type-caption text-ink-2">{climateNote}</p>
			{/if}
			<p class="m-0 type-caption text-ink-2">{copy.overrideNote}</p>
			{#if onRegionOverride}
				<button
					type="button"
					disabled={disabled}
					class="min-h-11 self-start text-15 font-medium text-blue-600 disabled:opacity-50"
					onclick={onRegionOverride}
				>
					{copy.overrideLabel}
				</button>
			{/if}
		</div>
	{/if}
</section>
