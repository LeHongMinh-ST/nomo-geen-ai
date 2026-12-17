<script lang="ts">
	import { cn } from '#lib/utils/cn';

	interface Props {
		value: number;
		max?: number;
		label?: string;
		unit?: string;
		source?: string;
		tone?: 'green' | 'yellow' | 'red' | 'blue';
		size?: 'sm' | 'md';
		class?: string;
	}

	let {
		value,
		max = 100,
		label = 'Điểm',
		unit,
		source,
		tone = 'green',
		size = 'md',
		class: className = ''
	}: Props = $props();

	const pct = $derived(max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0);
	const radius = 64;
	const arcLength = $derived(Math.PI * radius);
	const arcColor = $derived(
		tone === 'red'
			? 'var(--color-red-500)'
			: tone === 'yellow'
				? 'var(--color-yellow-500)'
				: tone === 'blue'
					? 'var(--color-blue-500)'
					: 'var(--color-green-leaf)'
	);
	const textColor = $derived(
		tone === 'red'
			? 'text-red-ink'
			: tone === 'yellow'
				? 'text-yellow-ink'
				: tone === 'blue'
					? 'text-blue-600'
					: 'text-green-700'
	);
	const formattedValue = $derived(new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(value));
	const ariaLabel = $derived.by(() => {
		const unitText = unit ? ` ${unit}` : '';
		const unitHasMax = Boolean(unit?.includes(String(max)));
		return unitHasMax
			? `${label}: ${formattedValue}${unitText}`
			: `${label}: ${formattedValue}${unitText} trên ${max}`;
	});
</script>

<div class={cn('flex flex-col items-center gap-1', className)} role="img" aria-label={ariaLabel}>
	<svg viewBox="0 0 180 104" class={size === 'sm' ? 'h-20 w-[140px]' : 'h-[104px] w-[180px]'} fill="none" aria-hidden="true">
		<path d="M 26 96 A 64 64 0 0 1 154 96" stroke="var(--color-line-soft)" stroke-width="14" stroke-linecap="round" />
		<path
			d="M 26 96 A 64 64 0 0 1 154 96"
			stroke={arcColor}
			stroke-width="14"
			stroke-linecap="round"
			stroke-dasharray={arcLength}
			stroke-dashoffset={arcLength * (1 - pct / 100)}
			style="transition: stroke-dashoffset 600ms var(--ease-screen)"
		/>
	</svg>
	<div class="-mt-14 flex flex-col items-center">
		<span class={cn(size === 'sm' ? 'text-24 font-semibold' : 'text-32 font-semibold', textColor)}>
			{formattedValue}
		</span>
		<span class="type-caption text-ink-2">{unit ?? '/ 100'}</span>
	</div>
	{#if source}
		<span class="type-caption text-ink-2">{source}</span>
	{/if}
</div>
