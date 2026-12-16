<script lang="ts">
	import { cn } from '#lib/utils/cn';

	interface Props {
		value: number;
		label?: string;
		showValue?: boolean;
		tone?: 'green' | 'blue' | 'yellow' | 'red' | 'orange';
		size?: 'sm' | 'md';
		class?: string;
	}

	let {
		value,
		label = 'Tiến độ',
		showValue = false,
		tone = 'green',
		size = 'md',
		class: className = ''
	}: Props = $props();

	const pct = $derived(Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0)));
	const fill: Record<NonNullable<Props['tone']>, string> = {
		green: 'bg-green-action',
		blue: 'bg-blue-500',
		yellow: 'bg-yellow-500',
		red: 'bg-red-500',
		orange: 'bg-orange-500'
	};
</script>

<div class={cn('flex flex-col gap-1.5', className)}>
	<div class="flex items-center justify-between gap-2 text-13 text-ink-2">
		<span>{label}</span>
		{#if showValue}<span class="font-medium text-ink">{Math.round(pct)}%</span>{/if}
	</div>
	<div
		role="progressbar"
		aria-label={label}
		aria-valuemin={0}
		aria-valuemax={100}
		aria-valuenow={Math.round(pct)}
		class={cn('w-full overflow-hidden rounded-pill bg-surface-fill', size === 'sm' ? 'h-2' : 'h-3.5')}
	>
		<div
			class={cn('h-full rounded-pill transition-[width] duration-300', fill[tone])}
			style={`width: ${pct}%`}
		></div>
	</div>
</div>
