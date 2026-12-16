<script lang="ts">
	import { cn } from '#lib/utils/cn';

	interface Props {
		active: number;
		count?: number;
		class?: string;
	}

	let { active, count = 3, class: className = '' }: Props = $props();

	const indices = $derived(Array.from({ length: count }, (_, index) => index));
</script>

<span class={cn('inline-flex items-center gap-2', className)} aria-hidden="true">
	{#each indices as index (index)}
		<span
			class={cn(
				'block rounded-pill transition-[width,height,background-color] duration-200',
				index === active ? 'h-2 w-[22px] bg-green-action' : 'size-2 bg-dot-muted'
			)}
		></span>
	{/each}
</span>
