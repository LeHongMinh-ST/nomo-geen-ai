<script lang="ts">
	import { cn } from '#lib/utils/cn';

	interface Props {
		animated?: boolean;
		compact?: boolean;
		class?: string;
	}

	let { animated = true, compact = false, class: className = '' }: Props = $props();

	const bars = [18, 34, 52, 40, 64, 30, 46, 58, 26, 42, 20];
	const opacities = [0.6, 0.73, 0.88, 0.78, 0.98, 0.7, 0.83, 0.93, 0.67, 0.8, 0.62];
	const delays = [0, 0.08, 0.16, 0.24, 0.32, 0.4, 0.48, 0.56, 0.64, 0.72, 0.8];

	const scale = $derived(compact ? 0.55 : 1);
	const gap = $derived(compact ? 'gap-1' : 'gap-1.5');
</script>

<div class={cn('flex items-center', gap, className)} aria-hidden="true">
	{#each bars as height, index (index)}
		<span
			class={cn(
				'block w-1.5 shrink-0 rounded-pill bg-green-600',
				animated && 'animate-voice-wave'
			)}
			style={`height: ${Math.round(height * scale)}px; opacity: ${opacities[index]}; animation-delay: ${delays[index]}s;`}
		></span>
	{/each}
</div>
