<script lang="ts">
	import {
		DateTimePicker,
		NumberUnitInput,
		SelectCombobox,
		type SelectOption,
		TextAreaField,
		type UnitOption
	} from '#lib/components';
	import { cn } from '#lib/utils/cn';
	import { cropStageOptions, onboardingFlowCopy } from '../constants';
	import type { CropDetailValue, DetailErrors } from '../types';

	interface Props {
		value?: CropDetailValue;
		errors?: DetailErrors;
		disabled?: boolean;
		class?: string;
		onchange?: (value: CropDetailValue) => void;
	}

	const defaultAreaUnits: UnitOption[] = [
		{ value: 'm²', label: 'm²', factorToBase: 1 },
		{ value: 'sào', label: 'sào BB', factorToBase: 360 },
		{ value: 'công', label: 'công NB', factorToBase: 1000 }
	];
	const stageOptions: SelectOption[] = cropStageOptions.map((option) => ({
		value: option.value,
		label: option.label
	}));
	const plantUnits: UnitOption[] = [{ value: 'gốc', label: 'gốc', factorToBase: 1 }];

	let {
		value = $bindable<CropDetailValue>({
			area: null,
			areaUnit: 'm²',
			plantCount: null,
			startDate: '',
			stage: '',
			note: ''
		}),
		errors = {},
		disabled = false,
		class: className = '',
		onchange
	}: Props = $props();

	const copy = onboardingFlowCopy.detail.crop;

	function update(patch: Partial<CropDetailValue>) {
		value = { ...value, ...patch };
		onchange?.(value);
	}
</script>

<div class={cn('flex flex-col gap-4', className)}>
	<NumberUnitInput
		label={copy.areaLabel}
		value={value.area}
		unit={value.areaUnit}
		units={defaultAreaUnits}
		baseUnit="m²"
		error={errors.area}
		disabled={disabled}
		approx
		onchange={(next, unit) => update({ area: next, areaUnit: unit })}
	/>
	<NumberUnitInput
		label={copy.plantCountLabel}
		value={value.plantCount}
		unit="gốc"
		units={plantUnits}
		baseUnit="gốc"
		min={0}
		step={1}
		showNormalized={false}
		error={errors.plantCount}
		disabled={disabled}
		onchange={(next) => update({ plantCount: next })}
	/>
	<DateTimePicker
		label={copy.startDateLabel}
		mode="date"
		value={value.startDate}
		error={errors.startDate}
		disabled={disabled}
		onchange={(next) => update({ startDate: next })}
	/>
	<SelectCombobox
		label={copy.stageLabel}
		options={stageOptions}
		value={value.stage}
		placeholder={copy.stagePlaceholder}
		disabled={disabled}
		onchange={(next) => update({ stage: next })}
	/>
	<TextAreaField
		label={copy.noteLabel}
		value={value.note}
		placeholder={copy.notePlaceholder}
		disabled={disabled}
		oninput={(event) => update({ note: event.currentTarget.value })}
	/>
</div>
