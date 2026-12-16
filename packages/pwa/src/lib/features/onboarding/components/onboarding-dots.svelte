<script lang="ts">
	import { cn } from '#lib/utils/cn';

	interface Props {
		active: number;
		count?: number;
		onSelect?: (index: number) => void;
		class?: string;
	}

	let { active, count = 3, onSelect, class: className = '' }: Props = $props();

	const indices = $derived(Array.from({ length: count }, (_, index) => index));
</script>

<div class={cn('inline-flex items-center', className)}>
	{#each indices as index (index)}
		<button
			type="button"
			class="inline-flex items-center justify-center px-1 py-2"
			aria-label={`Màn giới thiệu ${index + 1}`}
			aria-current={index === active ? 'step' : undefined}
			onclick={() => onSelect?.(index)}
		>
			<span
				class={cn(
					'block rounded-pill transition-[width,height,background-color] duration-300 ease-[var(--ease-screen)]',
					index === active ? 'h-2 w-[22px] bg-green-action' : 'size-2 bg-dot-muted'
				)}
			></span>
		</button>
	{/each}
</div>
