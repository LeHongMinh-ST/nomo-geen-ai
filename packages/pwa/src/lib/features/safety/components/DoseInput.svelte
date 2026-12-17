<script lang="ts">
	import NumberUnitInput from '#lib/components/NumberUnitInput.svelte';
	import { cn } from '#lib/utils/cn';
	import { defaultDoseUnits, safetyCopy } from '../constants';
	import type { DoseChange, DoseStatus, DoseUnit } from '../types';

	interface Props {
		value?: number | null;
		unit?: string;
		units?: DoseUnit[];
		recommendedMin?: number | null;
		recommendedMax?: number | null;
		recommendedUnit?: string;
		approx?: boolean;
		label?: string;
		hint?: string;
		error?: string;
		disabled?: boolean;
		id?: string;
		class?: string;
		onchange?: (change: DoseChange) => void;
	}

	let {
		value = $bindable<number | null>(null),
		unit = $bindable(''),
		units = defaultDoseUnits,
		recommendedMin = null,
		recommendedMax = null,
		recommendedUnit,
		approx = false,
		label = safetyCopy.dose.label,
		hint,
		error,
		disabled = false,
		id,
		class: className = '',
		onchange
	}: Props = $props();

	const formatter = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

	function factorFor(nextUnit: string): number {
		return units.find((item) => item.value === nextUnit)?.factorToBase ?? 1;
	}

	function computeStatus(nextValue: number | null, nextUnit: string): DoseStatus {
		if (nextValue == null || !Number.isFinite(nextValue)) return 'unknown';
		const selectedUnit = nextUnit || units[0]?.value || '';
		const selectedFactor = factorFor(selectedUnit);
		const baseValue = nextValue * selectedFactor;
		const recommendedUnitValue = recommendedUnit ?? selectedUnit;
		const recommendedFactor = factorFor(recommendedUnitValue);
		if (recommendedMin != null && baseValue < recommendedMin * recommendedFactor) return 'low';
		if (recommendedMax != null && baseValue > recommendedMax * recommendedFactor) return 'high';
		if (recommendedMin == null && recommendedMax == null) return 'unknown';
		return 'ok';
	}

	const selectedUnitValue = $derived(unit || units[0]?.value || '');
	const recommendedUnitValue = $derived(recommendedUnit ?? selectedUnitValue);
	const status = $derived<DoseStatus>(computeStatus(value, selectedUnitValue));

	const statusMessage = $derived.by(() => {
		if (status === 'ok') return safetyCopy.dose.ok;
		if (status === 'high') return safetyCopy.dose.high;
		if (status === 'low') return safetyCopy.dose.low;
		return undefined;
	});

	const inputStatus = $derived<'neutral' | 'ok' | 'warn' | 'error'>(
		status === 'ok' ? 'ok' : status === 'low' ? 'warn' : status === 'high' ? 'error' : 'neutral'
	);

	const recommendedText = $derived.by(() => {
		const fmt = (n: number) => formatter.format(n);
		if (recommendedMin != null && recommendedMax != null) {
			return safetyCopy.dose.range(fmt(recommendedMin), fmt(recommendedMax), recommendedUnitValue);
		}
		if (recommendedMin != null) {
			return safetyCopy.dose.rangeMinOnly(fmt(recommendedMin), recommendedUnitValue);
		}
		if (recommendedMax != null) {
			return safetyCopy.dose.rangeMaxOnly(fmt(recommendedMax), recommendedUnitValue);
		}
		return undefined;
	});

	function handleChange(nextValue: number | null, nextUnit: string) {
		const nextStatus = computeStatus(nextValue, nextUnit || selectedUnitValue);
		onchange?.({ value: nextValue, unit: nextUnit || selectedUnitValue, status: nextStatus });
	}
</script>

<div class={cn('flex flex-col gap-1.5', className)}>
	<NumberUnitInput
		{id}
		{label}
		{units}
		{approx}
		{error}
		{disabled}
		bind:value
		bind:unit
		status={inputStatus}
		statusMessage={statusMessage}
		placeholder="0"
		onchange={handleChange}
	/>
	{#if recommendedText}
		<p class="m-0 type-caption text-ink-2">{recommendedText}</p>
	{/if}
	{#if hint && !recommendedText}
		<p class="m-0 type-caption text-ink-2">{hint}</p>
	{/if}
</div>
