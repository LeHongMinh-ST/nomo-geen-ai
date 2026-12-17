<script lang="ts">
	import { Dialog as DialogPrimitive } from 'bits-ui';
	import type { Snippet } from 'svelte';
	import { cn } from '#lib/utils/cn';

	interface Props {
		open?: boolean;
		title: string;
		description?: string;
		class?: string;
		children: Snippet;
	}

	let {
		open = $bindable(false),
		title,
		description,
		class: className = '',
		children
	}: Props = $props();
</script>

<DialogPrimitive.Root bind:open>
	<DialogPrimitive.Portal>
		<DialogPrimitive.Overlay class="fixed inset-0 z-50 bg-overlay-soft animate-overlay-in" />
		<DialogPrimitive.Content
			class={cn(
				'safe-pb-sheet fixed bottom-0 left-1/2 z-50 flex w-full max-w-[430px] -translate-x-1/2 flex-col gap-2.5 rounded-t-[28px] bg-white px-5 pt-[22px] text-ink shadow-capsule animate-sheet-in focus:outline-none',
				className
			)}
		>
			<span class="mx-auto mb-1 block h-[5px] w-10 rounded-pill bg-handle" aria-hidden="true"></span>
			<DialogPrimitive.Title class="type-section m-0 text-ink">{title}</DialogPrimitive.Title>
			{#if description}
				<DialogPrimitive.Description class="type-body m-0 text-ink-2">
					{description}
				</DialogPrimitive.Description>
			{/if}
			{@render children()}
		</DialogPrimitive.Content>
	</DialogPrimitive.Portal>
</DialogPrimitive.Root>
