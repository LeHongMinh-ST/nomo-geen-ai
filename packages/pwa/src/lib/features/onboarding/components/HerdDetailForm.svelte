<script lang="ts">
	import {
		DateTimePicker,
		NumberUnitInput,
		Switch,
		TextField,
		type UnitOption
	} from '#lib/components';
	import { cn } from '#lib/utils/cn';
	import { onboardingFlowCopy } from '../constants';
	import type { DetailErrors, HerdDetailValue } from '../types';

	interface Props {
		value?: HerdDetailValue;
		errors?: DetailErrors;
		disabled?: boolean;
		class?: string;
		onchange?: (value: HerdDetailValue) => void;
	}

	const copy = onboardingFlowCopy.detail.herd;
	const countUnits: UnitOption[] = [{ value: 'con', label: 'con', factorToBase: 1 }];
	const ageUnits: UnitOption[] = [{ value: 'ngày', label: 'ngày', factorToBase: 1 }];

	let {
		value = $bindable<HerdDetailValue>({
			purpose: 'meat',
			headCount: null,
			startDate: '',
			ageDays: null,
			vaccinated: false,
			vaccineNote: ''
		}),
		errors = {},
		disabled = false,
		class: className = '',
		onchange
	}: Props = $props();

	function update(patch: Partial<HerdDetailValue>) {
		value = { ...value, ...patch };
		onchange?.(value);
	}
</script>

<div class={cn('flex flex-col gap-4', className)}>
	<fieldset class="m-0 flex flex-col gap-2 border-0 p-0" aria-label={copy.purposeLabel}>
		<legend class="p-0 text-15 font-medium text-ink">{copy.purposeLabel}</legend>
		<div class="flex flex-wrap gap-2">
			{#each copy.purposes as option (option.value)}
				{@const selected = value.purpose === option.value}
				<button
					type="button"
					aria-pressed={selected}
					{disabled}
					class={cn(
						'min-h-11 rounded-pill border px-4 text-15 transition-colors disabled:cursor-not-allowed disabled:opacity-60',
						selected
							? 'border-green-600 bg-green-600 font-medium text-white active:bg-green-pressed'
							: 'border-line bg-white font-normal text-green-700 active:bg-mint-50'
					)}
					onclick={() => update({ purpose: option.value })}
				>
					{option.label}
				</button>
			{/each}
		</div>
	</fieldset>
	<NumberUnitInput
		label={copy.headCountLabel}
		value={value.headCount}
		unit="con"
		units={countUnits}
		baseUnit="con"
		min={0}
		step={1}
		showNormalized={false}
		error={errors.headCount}
		disabled={disabled}
		onchange={(next) => update({ headCount: next })}
	/>
	<DateTimePicker
		label={copy.startDateLabel}
		mode="date"
		value={value.startDate}
		error={errors.startDate}
		disabled={disabled}
		onchange={(next) => update({ startDate: next })}
	/>
	<NumberUnitInput
		label={copy.ageDaysLabel}
		value={value.ageDays}
		unit="ngày"
		units={ageUnits}
		baseUnit="ngày"
		min={0}
		step={1}
		showNormalized={false}
		hint={copy.ageDaysHint}
		error={errors.ageDays}
		disabled={disabled}
		onchange={(next) => update({ ageDays: next })}
	/>
	<Switch
		checked={value.vaccinated}
		label={copy.vaccinatedLabel}
		disabled={disabled}
		onchange={(checked) => update({ vaccinated: checked })}
	/>
	{#if value.vaccinated}
		<TextField
			label={copy.vaccineNoteLabel}
			placeholder={copy.vaccineNotePlaceholder}
			value={value.vaccineNote}
			disabled={disabled}
			oninput={(event) => update({ vaccineNote: event.currentTarget.value })}
		/>
	{/if}
</div>
