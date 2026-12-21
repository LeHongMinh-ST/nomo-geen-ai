<script lang="ts">
	import BottomSheet from '#lib/components/BottomSheet.svelte';
	import Button from '#lib/components/Button.svelte';
	import DateTimePicker from '#lib/components/DateTimePicker.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import SelectCombobox from '#lib/components/SelectCombobox.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import type { FarmProfileUnit, PatchProductionUnitRequest } from '#lib/kernel/api';
	import { productionProfileCopy } from '../constants';
	import {
		buildUnitPatch,
		type FormErrors,
		profileFormOptions,
		type UnitFormValues,
		unitToForm,
	} from '../profile-model';

	interface Props {
		open?: boolean;
		unit: FarmProfileUnit;
		saving?: boolean;
		errorMessage?: string | null;
		onsubmit?: (patch: PatchProductionUnitRequest) => void | Promise<void>;
	}

	let {
		open = $bindable(false),
		unit,
		saving = false,
		errorMessage,
		onsubmit,
	}: Props = $props();

	const copy = productionProfileCopy.forms;
	let values = $state<UnitFormValues>({
		speciesLabel: '',
		speciesId: '',
		domain: 'CROP',
		variety: '',
		purpose: '',
		plantingMethod: '',
		startDate: '',
		areaM2: '',
		plantCount: '',
		stockCount: '',
		status: 'ACTIVE',
	});
	let errors = $state<FormErrors<UnitFormValues>>({});

	$effect(() => {
		if (!open) return;
		values = unitToForm(unit);
		errors = {};
	});

	function submit(): void {
		const result = buildUnitPatch(unit, values);
		errors = result.errors;
		if (!result.payload) {
			if (Object.keys(result.errors).length === 0) open = false;
			return;
		}
		void onsubmit?.(result.payload);
	}
</script>

<BottomSheet bind:open title={copy.unitTitle} description={copy.unitDescription}>
	<div class="flex max-h-[70dvh] flex-col gap-3 overflow-y-auto px-0.5 pb-3">
		{#if errorMessage}
			<InlineBanner tone="danger" title={copy.saveErrorTitle} description={errorMessage} />
		{/if}
		<SelectCombobox
			label={copy.fields.domain}
			options={profileFormOptions.unitDomain}
			bind:value={values.domain}
			error={errors.domain}
			searchable={false}
		/>
		<TextField
			label={copy.fields.speciesLabel}
			bind:value={values.speciesLabel}
			error={errors.speciesLabel}
			maxlength={160}
			required
		/>
		<TextField
			label={copy.fields.speciesId}
			bind:value={values.speciesId}
			error={errors.speciesId}
			maxlength={80}
		/>
		<TextField
			label={copy.fields.variety}
			bind:value={values.variety}
			error={errors.variety}
			maxlength={160}
		/>
		<TextField
			label={copy.fields.unitPurpose}
			bind:value={values.purpose}
			error={errors.purpose}
			maxlength={80}
		/>
		{#if values.domain === 'CROP'}
			<TextField
				label={copy.fields.plantingMethod}
				bind:value={values.plantingMethod}
				error={errors.plantingMethod}
				maxlength={80}
			/>
		{/if}
		<DateTimePicker
			label={copy.fields.startDate}
			bind:value={values.startDate}
			mode="date"
			error={errors.startDate}
			placeholder="Chọn ngày"
		/>
		<TextField
			label={copy.fields.areaM2}
			bind:value={values.areaM2}
			error={errors.areaM2}
			inputmode="decimal"
		/>
		{#if values.domain === 'CROP'}
			<TextField
				label={copy.fields.plantCount}
				bind:value={values.plantCount}
				error={errors.plantCount}
				inputmode="numeric"
			/>
		{:else}
			<TextField
				label={copy.fields.stockCount}
				bind:value={values.stockCount}
				error={errors.stockCount}
				inputmode="numeric"
			/>
		{/if}
		<SelectCombobox
			label={copy.fields.status}
			options={profileFormOptions.unitStatus}
			bind:value={values.status}
			error={errors.status}
			searchable={false}
		/>
		<div class="flex gap-2 pb-2">
			<Button variant="tonal-green" size="l" full onclick={() => (open = false)}>
				{copy.cancel}
			</Button>
			<Button variant="primary" size="l" full loading={saving} onclick={submit}>
				{saving ? copy.saving : copy.save}
			</Button>
		</div>
	</div>
</BottomSheet>
