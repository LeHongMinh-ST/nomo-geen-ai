<script lang="ts">
	import { cn } from '#lib/utils/cn';
	import Icon from './Icon.svelte';
	import type { UnitOption } from './types';

	interface Props {
		label?: string;
		value?: number | null;
		unit?: string;
		units?: UnitOption[];
		baseUnit?: string;
		placeholder?: string;
		hint?: string;
		error?: string;
		approx?: boolean;
		status?: 'neutral' | 'ok' | 'warn' | 'error';
		statusMessage?: string;
		disabled?: boolean;
		min?: number;
		max?: number;
		step?: number;
		showNormalized?: boolean;
		id?: string;
		class?: string;
		onchange?: (value: number | null, unit: string, baseValue: number | null) => void;
	}

	const fallbackUnits: UnitOption[] = [{ value: 'm²', label: 'm²', factorToBase: 1 }];
	const uid = $props.id();
	let {
		label,
		value = $bindable<number | null>(null),
		unit = $bindable(''),
		units = fallbackUnits,
		baseUnit = units[0]?.value ?? 'm²',
		placeholder = '0',
		hint,
		error,
		approx = false,
		status = 'neutral',
		statusMessage,
		disabled = false,
		min,
		max,
		step = 1,
		showNormalized = true,
		id = uid,
		class: className = '',
		onchange
	}: Props = $props();

	let unitOpen = $state(false);
	const selectedUnit = $derived(units.find((item) => item.value === unit) ?? units[0]);
	const selectedUnitValue = $derived(selectedUnit?.value ?? unit);
	const normalized = $derived.by(() => {
		if (value == null || !selectedUnit?.factorToBase) return null;
		return value * selectedUnit.factorToBase;
	});
	const baseLabel = $derived(selectedUnit?.value === baseUnit ? '' : baseUnit);
	const displayNormalized = $derived(
		showNormalized && normalized != null && selectedUnitValue !== baseUnit
	);
	const formatter = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

	const statusStyles = $derived.by(() => {
		if (error || status === 'error') {
			return { border: 'border-red-500', message: 'text-red-ink', icon: 'alert-circle' as const };
		}
		if (status === 'warn') {
			return { border: 'border-orange-border-2', message: 'text-orange-ink-2', icon: 'alert-circle' as const };
		}
		if (status === 'ok') {
			return { border: 'border-green-action', message: 'text-green-700', icon: 'check' as const };
		}
		return { border: 'border-card-border', message: 'text-ink-2', icon: 'info' as const };
	});

	function emitChange() {
		onchange?.(value, selectedUnitValue, normalized);
	}

	function selectUnit(next: UnitOption) {
		unit = next.value;
		unitOpen = false;
		emitChange();
	}
</script>

<div class={cn('flex flex-col gap-1.5', className)}>
	{#if label}
		<label for={id} class="text-15 font-medium text-ink">{label}</label>
	{/if}
	<div
		class={cn(
			'flex min-h-[52px] items-center rounded-input border-[1.5px] bg-white transition-colors focus-within:border-green-action',
			statusStyles.border,
			disabled && 'opacity-60'
		)}
	>
		<input
			{id}
			type="number"
			inputmode="decimal"
			bind:value
			{placeholder}
			{disabled}
			{min}
			{max}
			{step}
			aria-invalid={error || status === 'error' ? 'true' : undefined}
			class="min-h-[48px] min-w-0 flex-1 bg-transparent px-4 text-16 text-ink outline-none placeholder:text-ink-placeholder disabled:cursor-not-allowed"
			oninput={emitChange}
		/>
		{#if approx}
			<span
				class="mr-1 shrink-0 rounded-md bg-surface-fill px-2 py-1 text-13 font-medium text-ink-2"
				title="Giá trị ước tính"
			>
				~
			</span>
		{/if}
		<div class="relative shrink-0">
			{#if units.length > 1}
				<button
					type="button"
					{disabled}
					aria-haspopup="listbox"
					aria-expanded={unitOpen}
					aria-label="Chọn đơn vị"
					class="flex min-h-11 items-center gap-1 rounded-pill border border-line bg-surface-tint px-3 text-14 font-medium text-ink disabled:cursor-not-allowed"
					onclick={() => (unitOpen = !unitOpen)}
				>
					{selectedUnitValue}
					<Icon name="chevron-down" size={14} strokeWidth={2} />
				</button>
				{#if unitOpen}
					<div
						role="listbox"
						class="absolute right-0 z-30 mt-1 min-w-32 rounded-card border-[1.5px] border-card-border bg-white p-1 shadow-lift-1"
					>
						{#each units as option (option.value)}
							<button
								type="button"
								role="option"
								aria-selected={option.value === selectedUnitValue}
								class={cn(
									'flex min-h-10 w-full items-center justify-between gap-2 rounded-block-sm px-3 text-left text-14',
									option.value === selectedUnitValue ? 'bg-mint-50 text-green-700' : 'text-ink active:bg-surface-fill'
								)}
								onclick={() => selectUnit(option)}
							>
								{option.label}
								{#if option.value === selectedUnitValue}
									<Icon name="check" size={14} strokeWidth={2.5} />
								{/if}
							</button>
						{/each}
					</div>
				{/if}
			{:else}
				<span class="flex min-h-11 items-center pr-4 text-14 font-medium text-ink-2">
					{selectedUnitValue}
				</span>
			{/if}
		</div>
	</div>

	{#if displayNormalized}
		<p class="m-0 type-caption text-ink-2">
			≈ {formatter.format(normalized ?? 0)} {baseLabel}
		</p>
	{/if}
	{#if error}
		<p class="m-0 flex items-center gap-1 type-caption text-red-ink" role="alert">
			<Icon name="alert-circle" size={16} strokeWidth={2} class="shrink-0" />
			{error}
		</p>
	{:else if statusMessage}
		<p class={cn('m-0 flex items-center gap-1 type-caption', statusStyles.message)}>
			<Icon name={statusStyles.icon} size={14} strokeWidth={2.25} class="shrink-0" />
			{statusMessage}
		</p>
	{:else if hint}
		<p class="m-0 type-caption text-ink-2">{hint}</p>
	{/if}
</div>
