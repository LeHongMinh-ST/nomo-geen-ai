<script lang="ts">
	import { cn } from '#lib/utils/cn';

	interface Props {
		values: number[];
		label?: string;
		tone?: 'green' | 'red' | 'blue';
		class?: string;
	}

	let { values, label = 'Biến động', tone = 'green', class: className = '' }: Props = $props();
	const width = 100;
	const height = 28;
	const min = $derived(values.length ? Math.min(...values) : 0);
	const max = $derived(values.length ? Math.max(...values) : 1);
	const range = $derived(max - min || 1);
	const points = $derived(
		values
			.map((value, index) => {
				const x = values.length === 1 ? width / 2 : (index / (values.length - 1)) * width;
				const y = height - 2 - ((value - min) / range) * (height - 4);
				return `${x},${y}`;
			})
			.join(' ')
	);
	const stroke = $derived(tone === 'red' ? 'var(--color-red-500)' : tone === 'blue' ? 'var(--color-blue-500)' : 'var(--color-green-action)');
</script>

<svg
	viewBox={`0 0 ${width} ${height}`}
	class={cn('h-7 w-[100px]', className)}
	role="img"
	aria-label={`${label}: ${values.join(', ')}`}
	fill="none"
>
	<polyline {points} stroke={stroke} stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
</svg>
