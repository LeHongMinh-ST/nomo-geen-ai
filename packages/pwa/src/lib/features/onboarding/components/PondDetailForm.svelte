<script lang="ts">
	import {
		DateTimePicker,
		NumberUnitInput,
		SelectCombobox,
		type SelectOption,
		Switch,
		TextField,
		type UnitOption
	} from '#lib/components';
	import { cn } from '#lib/utils/cn';
	import { onboardingFlowCopy, pondTypeOptions } from '../constants';
	import type { DetailErrors, PondDetailValue } from '../types';

	interface Props {
		value?: PondDetailValue;
		speciesOptions?: SelectOption[];
		errors?: DetailErrors;
		disabled?: boolean;
		class?: string;
		onchange?: (value: PondDetailValue) => void;
	}

	const copy = onboardingFlowCopy.detail.pond;
	const pondTypes: SelectOption[] = pondTypeOptions.map((option) => ({
		value: option.value,
		label: option.label
	}));
	const areaUnits: UnitOption[] = [
		{ value: 'm²', label: 'm²', factorToBase: 1 },
		{ value: 'sào', label: 'sào BB', factorToBase: 360 },
		{ value: 'công', label: 'công NB', factorToBase: 1000 }
	];
	const depthUnits: UnitOption[] = [{ value: 'm', label: 'm', factorToBase: 1 }];
	const countUnits: UnitOption[] = [{ value: 'con', label: 'con', factorToBase: 1 }];

	let {
		value = $bindable<PondDetailValue>({
			pondType: 'earth',
			area: null,
			areaUnit: 'm²',
			depthM: null,
			aerated: false,
			stockingSpecies: '',
			stockingDate: '',
			stockingCount: null,
			fingerlingSize: ''
		}),
		speciesOptions = [],
		errors = {},
		disabled = false,
		class: className = '',
		onchange
	}: Props = $props();

	const normalizedArea = $derived.by(() => {
		if (value.area == null) return null;
		const unit = areaUnits.find((item) => item.value === value.areaUnit);
		return value.area * (unit?.factorToBase ?? 1);
	});
	const volume = $derived.by(() => {
		if (normalizedArea == null || value.depthM == null) return null;
		const result = normalizedArea * value.depthM;
		if (!Number.isFinite(result) || result <= 0) return null;
		return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(result);
	});

	function update(patch: Partial<PondDetailValue>) {
		value = { ...value, ...patch };
		onchange?.(value);
	}
</script>

<div class={cn('flex flex-col gap-4', className)}>
	<SelectCombobox
		label={copy.pondTypeLabel}
		options={pondTypes}
		value={value.pondType}
		disabled={disabled}
		error={errors.pondType}
		onchange={(next) => update({ pondType: next })}
	/>
	<NumberUnitInput
		label={copy.areaLabel}
		value={value.area}
		unit={value.areaUnit}
		units={areaUnits}
		baseUnit="m²"
		error={errors.area}
		disabled={disabled}
		approx
		onchange={(next, unit) => update({ area: next, areaUnit: unit })}
	/>
	<NumberUnitInput
		label={copy.depthLabel}
		value={value.depthM}
		unit="m"
		units={depthUnits}
		baseUnit="m"
		min={0}
		step={0.1}
		showNormalized={false}
		error={errors.depthM}
		disabled={disabled}
		onchange={(next) => update({ depthM: next })}
	/>
	{#if volume}
		<p class="m-0 rounded-block border border-mint-200 bg-mint-50 px-3 py-2 type-caption text-green-700" role="status">
			{copy.volumeLabel(volume)}
		</p>
	{/if}
	<Switch
		checked={value.aerated}
		label={copy.aeratedLabel}
		disabled={disabled}
		onchange={(checked) => update({ aerated: checked })}
	/>
	<SelectCombobox
		label={copy.stockingSpeciesLabel}
		options={speciesOptions}
		value={value.stockingSpecies}
		placeholder={copy.stockingSpeciesPlaceholder}
		error={errors.stockingSpecies}
		disabled={disabled}
		onchange={(next) => update({ stockingSpecies: next })}
	/>
	<DateTimePicker
		label={copy.stockingDateLabel}
		mode="date"
		value={value.stockingDate}
		error={errors.stockingDate}
		disabled={disabled}
		onchange={(next) => update({ stockingDate: next })}
	/>
	<NumberUnitInput
		label={copy.stockingCountLabel}
		value={value.stockingCount}
		unit="con"
		units={countUnits}
		baseUnit="con"
		min={0}
		step={1}
		showNormalized={false}
		error={errors.stockingCount}
		disabled={disabled}
		onchange={(next) => update({ stockingCount: next })}
	/>
	<TextField
		label={copy.fingerlingSizeLabel}
		placeholder={copy.fingerlingSizePlaceholder}
		value={value.fingerlingSize}
		disabled={disabled}
		oninput={(event) => update({ fingerlingSize: event.currentTarget.value })}
	/>
</div>
