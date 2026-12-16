<script lang="ts">
	import { cn } from '#lib/utils/cn';

	interface Props {
		count: number;
		current: number;
		label?: string;
		class?: string;
		onselect?: (index: number) => void;
	}

	let { count, current, label = 'Chọn trang', class: className = '', onselect }: Props = $props();
</script>

<div role="tablist" aria-label={label} class={cn('flex items-center justify-center gap-1', className)}>
	{#each Array.from({ length: count }, (_, index) => index) as index (index)}
		<button
			type="button"
			role="tab"
			aria-selected={index === current}
			aria-label={`Trang ${index + 1}/${count}`}
			class="flex size-11 items-center justify-center"
			onclick={() => onselect?.(index)}
		>
			<span
				class={cn(
					'block rounded-pill transition-[width,background-color] duration-200',
					index === current ? 'h-2 w-[22px] bg-green-action' : 'size-2 bg-dot-muted'
				)}
			></span>
		</button>
	{/each}
</div>
