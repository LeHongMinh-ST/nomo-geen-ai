<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { cn } from '#lib/utils/cn';
	import { captureCopy } from '../constants';
	import type { CaptureChoice, CaptureFallbackAction } from '../types';

	interface Props {
		options: CaptureChoice[];
		value?: string | string[];
		multiple?: boolean;
		maxCandidates?: number;
		fallbackActions?: CaptureFallbackAction[];
		disabled?: boolean;
		class?: string;
		onchange?: (value: string | string[]) => void;
		onfallback?: (action: CaptureFallbackAction) => void;
	}

	let {
		options,
		value = $bindable(''),
		multiple = false,
		maxCandidates = 4,
		fallbackActions = [],
		disabled = false,
		class: className = '',
		onchange,
		onfallback
	}: Props = $props();

	const selectedValues = $derived(Array.isArray(value) ? value : value ? [value] : []);
	const visibleOptions = $derived(options.slice(0, Math.max(1, maxCandidates)));
	const fallbackLabels: Record<CaptureFallbackAction, string> = captureCopy.fallback;

	function choose(option: CaptureChoice) {
		if (disabled) return;
		if (multiple) {
			const next = selectedValues.includes(option.value)
				? selectedValues.filter((item) => item !== option.value)
				: [...selectedValues, option.value];
			value = next;
			onchange?.(next);
			return;
		}
		value = option.value;
		onchange?.(option.value);
	}
</script>

<div class={cn('flex flex-wrap gap-2', className)}>
	{#each visibleOptions as option (option.value)}
		{@const selected = selectedValues.includes(option.value)}
		<button
			type="button"
			disabled={disabled}
			aria-pressed={selected}
			class={cn(
				'flex min-h-12 max-w-full items-center gap-2 rounded-pill border-[1.5px] px-4 py-2 text-left text-15 transition-colors disabled:cursor-not-allowed disabled:opacity-50',
				selected
					? 'border-green-600 bg-green-600 font-medium text-white active:bg-green-pressed'
					: 'border-line bg-white text-ink active:bg-mint-50'
			)}
			onclick={() => choose(option)}
		>
			{#if option.icon}
				<span
					class={cn(
						'flex size-8 shrink-0 items-center justify-center rounded-pill',
						selected ? 'bg-white text-green-700' : 'bg-mint-50 text-green-700'
					)}
				>
					<Icon name={option.icon} size={18} strokeWidth={1.75} />
				</span>
			{/if}
			<span class="flex min-w-0 flex-col gap-0.5">
				<span class="leading-5">{option.label}</span>
				{#if option.description}
					<span class={cn('type-caption', selected ? 'text-white/85' : 'text-ink-2')}>
						{option.description}
					</span>
				{/if}
			</span>
			{#if selected}
				<Icon name="check" size={16} strokeWidth={2.5} class="shrink-0" />
			{/if}
		</button>
	{/each}
	{#each fallbackActions as action (action)}
		<button
			type="button"
			disabled={disabled}
			class="flex min-h-12 items-center justify-center rounded-pill border-[1.5px] border-dashed border-card-border bg-white px-4 text-15 text-ink-2 transition-colors disabled:cursor-not-allowed disabled:opacity-50 active:bg-surface-fill"
			onclick={() => onfallback?.(action)}
		>
			{fallbackLabels[action]}
		</button>
	{/each}
</div>

