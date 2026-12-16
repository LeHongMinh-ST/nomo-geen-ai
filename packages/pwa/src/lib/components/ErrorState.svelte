<script lang="ts">
	import { cn } from '#lib/utils/cn';
	import Button from './Button.svelte';
	import Icon from './Icon.svelte';

	interface Props {
		title?: string;
		description?: string;
		actionLabel?: string;
		onAction?: () => void;
		class?: string;
	}

	let {
		title = 'Mất kết nối mạng',
		description,
		actionLabel = 'Thử lại',
		onAction,
		class: className = ''
	}: Props = $props();
</script>

<div
	class={cn(
		'flex items-center gap-3.5 rounded-card border-[1.5px] border-red-border bg-white p-[18px]',
		className
	)}
>
	<span
		class="flex size-16 shrink-0 items-center justify-center rounded-pill bg-white shadow-inset-ring"
	>
		<Icon name="wifi-off" size={30} strokeWidth={1.5} class="text-green-700" />
	</span>
	<div class="flex min-w-0 flex-1 flex-col items-start gap-2">
		<p class="m-0 text-16 font-medium text-ink">{title}</p>
		{#if description}
			<p class="m-0 type-caption text-ink-2">{description}</p>
		{/if}
		<Button variant="tonal-blue" size="m" onclick={onAction}>{actionLabel}</Button>
	</div>
</div>
