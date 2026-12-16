<script lang="ts">
	import { cn } from '#lib/utils/cn';
	import Icon from './Icon.svelte';

	export type TimeSlotValue = 'now' | 'morning' | 'afternoon' | 'custom';

	interface Props {
		label?: string;
		value?: TimeSlotValue;
		customLabel?: string;
		hint?: string;
		disabled?: boolean;
		class?: string;
		onchange?: (value: TimeSlotValue) => void;
	}

	let {
		label,
		value = $bindable<TimeSlotValue>('now'),
		customLabel = 'Giờ khác',
		hint,
		disabled = false,
		class: className = '',
		onchange
	}: Props = $props();

	const options = $derived<{ value: TimeSlotValue; label: string; icon: 'clock' | 'thoi-tiet' }[]>([
		{ value: 'now', label: 'Bây giờ', icon: 'clock' },
		{ value: 'morning', label: 'Sáng mai', icon: 'thoi-tiet' },
		{ value: 'afternoon', label: 'Chiều nay', icon: 'thoi-tiet' },
		{ value: 'custom', label: customLabel, icon: 'clock' }
	]);

	function select(next: TimeSlotValue) {
		if (disabled) return;
		value = next;
		onchange?.(next);
	}
</script>

<div class={cn('flex flex-col gap-1.5', className)}>
	{#if label}
		<span class="text-15 font-medium text-ink">{label}</span>
	{/if}
	<fieldset
		aria-label={label ?? 'Chọn thời điểm'}
		class="m-0 grid grid-cols-2 gap-2 border-0 p-0"
	>
		{#each options as option (option.value)}
			<button
				type="button"
				aria-pressed={value === option.value}
				{disabled}
				class={cn(
					'flex min-h-12 items-center gap-2 rounded-input border-[1.5px] px-3 text-left text-15 transition-colors disabled:cursor-not-allowed disabled:opacity-60',
					value === option.value
						? 'border-green-action bg-mint-50 font-semibold text-green-700'
						: 'border-card-border bg-white text-ink active:bg-surface-fill'
				)}
				onclick={() => select(option.value)}
			>
				<Icon name={option.icon} size={18} strokeWidth={1.75} class={value === option.value ? 'text-green-700' : 'text-ink-2'} />
				<span>{option.label}</span>
			</button>
		{/each}
	</fieldset>
	{#if hint}
		<p class="m-0 type-caption text-ink-2">{hint}</p>
	{/if}
</div>
