<script lang="ts">
	import { cn } from '#lib/utils/cn';
	import type { ChartPoint } from './types';

	interface Props {
		points: ChartPoint[];
		title?: string;
		unit?: string;
		source?: string;
		height?: number;
		class?: string;
	}

	let { points, title, unit, source, height = 140, class: className = '' }: Props = $props();

	const width = 320;
	const padding = 18;
	const values = $derived(points.map((point) => point.value));
	const min = $derived(values.length ? Math.min(...values) : 0);
	const max = $derived(values.length ? Math.max(...values) : 1);
	const range = $derived(max - min || 1);
	const coordinates = $derived(
		points.map((point, index) => {
			const x = points.length === 1 ? width / 2 : padding + (index / (points.length - 1)) * (width - padding * 2);
			const y = padding + (1 - (point.value - min) / range) * (height - padding * 2);
			return { x, y };
		})
	);
	const polyline = $derived(coordinates.map((point) => `${point.x},${point.y}`).join(' '));
	const area = $derived(
		coordinates.length
			? `M ${coordinates[0].x} ${height - padding} ${coordinates.map((p) => `L ${p.x} ${p.y}`).join(' ')} L ${coordinates[coordinates.length - 1].x} ${height - padding} Z`
			: ''
	);
	const ariaLabel = $derived(`${title ?? 'Biểu đồ'}${unit ? ` (${unit})` : ''}: ${values.join(', ')}`);
</script>

<figure class={cn('m-0 flex flex-col gap-2 rounded-card border-[1.5px] border-card-border bg-white p-4', className)}>
	{#if title || unit}
		<figcaption class="flex items-start justify-between gap-2">
			{#if title}<span class="text-16 font-medium text-ink">{title}</span>{/if}
			{#if unit}<span class="type-caption text-ink-2">{unit}</span>{/if}
		</figcaption>
	{/if}
	<svg viewBox={`0 0 ${width} ${height}`} class="h-auto w-full" role="img" aria-label={ariaLabel}>
		{#if coordinates.length}
			<path d={area} fill="var(--color-mint-100)" opacity="0.7" />
			<polyline points={polyline} fill="none" stroke="var(--color-green-action)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />
			{#each coordinates as point, index (index)}
				<circle cx={point.x} cy={point.y} r="4" fill="var(--color-green-action)" stroke="white" stroke-width="2" />
			{/each}
		{/if}
	</svg>
	{#if points.length}
		<div class="flex justify-between type-caption text-ink-2">
			<span>{points[0].label ?? ''}</span>
			<span>{points[points.length - 1].label ?? ''}</span>
		</div>
	{:else}
		<p class="m-0 type-body text-ink-2">Chưa có dữ liệu</p>
	{/if}
	{#if source}<span class="type-caption text-ink-2">{source}</span>{/if}
</figure>
