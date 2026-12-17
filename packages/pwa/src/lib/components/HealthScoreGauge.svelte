<script lang="ts">
	import Gauge from './Gauge.svelte';

	interface Props {
		score: number;
		label?: string;
		source?: string;
		size?: 'sm' | 'md';
		class?: string;
	}

	let {
		score,
		label = 'Điểm sức khỏe',
		source,
		size = 'md',
		class: className = ''
	}: Props = $props();
	const tone = $derived(score >= 75 ? 'green' : score >= 50 ? 'yellow' : 'red');
</script>

<div class={className}>
	<Gauge value={score} max={100} {label} unit="/ 100" {tone} {source} {size} />
</div>
