<script lang="ts">
	import type { SelectOption } from '#lib/components';
	import { cn } from '#lib/utils/cn';
	import { onboardingFlowCopy } from '../constants';
	import type {
		CropDetailValue,
		DetailErrors,
		HerdDetailValue,
		PondDetailValue,
		ProductionUnitDraft
	} from '../types';
	import CropDetailForm from './CropDetailForm.svelte';
	import HerdDetailForm from './HerdDetailForm.svelte';
	import PondDetailForm from './PondDetailForm.svelte';

	interface Props {
		unit: ProductionUnitDraft;
		speciesOptions?: SelectOption[];
		errors?: DetailErrors;
		index?: number;
		total?: number;
		disabled?: boolean;
		class?: string;
		onchange?: (unit: ProductionUnitDraft) => void;
	}

	let {
		unit,
		speciesOptions = [],
		errors = {},
		index = 1,
		total = 1,
		disabled = false,
		class: className = '',
		onchange
	}: Props = $props();

	const copy = onboardingFlowCopy.detail;

	const defaultCrop: CropDetailValue = {
		area: null,
		areaUnit: 'm²',
		plantCount: null,
		startDate: '',
		stage: '',
		note: ''
	};
	const defaultHerd: HerdDetailValue = {
		purpose: 'meat',
		headCount: null,
		startDate: '',
		ageDays: null,
		vaccinated: false,
		vaccineNote: ''
	};
	const defaultPond: PondDetailValue = {
		pondType: 'earth',
		area: null,
		areaUnit: 'm²',
		depthM: null,
		aerated: false,
		stockingSpecies: '',
		stockingDate: '',
		stockingCount: null,
		fingerlingSize: ''
	};

	function emit(patch: Partial<ProductionUnitDraft>) {
		onchange?.({ ...unit, ...patch });
	}
</script>

<section class={cn('flex flex-col gap-4', className)} aria-label={`${copy.title} ${unit.label}`}>
	<div class="flex flex-col gap-1">
		<p class="m-0 type-caption text-ink-2" role="status">
			{copy.progressLabel(index, total)}
		</p>
		<h2 class="type-card-title m-0 text-ink">{unit.label}</h2>
	</div>

	{#if unit.domain === 'crop'}
		<CropDetailForm
			value={unit.crop ?? defaultCrop}
			{errors}
			{disabled}
			onchange={(next) => emit({ crop: next })}
		/>
	{:else if unit.domain === 'herd'}
		<HerdDetailForm
			value={unit.herd ?? defaultHerd}
			{errors}
			{disabled}
			onchange={(next) => emit({ herd: next })}
		/>
	{:else}
		<PondDetailForm
			value={unit.pond ?? defaultPond}
			{speciesOptions}
			{errors}
			{disabled}
			onchange={(next) => emit({ pond: next })}
		/>
	{/if}
</section>
