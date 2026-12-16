<script lang="ts">
	import { cn } from '#lib/utils/cn';
	import PotPlant from './PotPlant.svelte';
	import Button from './Button.svelte';

	interface Props {
		title: string;
		description?: string;
		actionLabel?: string;
		onAction?: () => void;
		class?: string;
	}

	let { title, description, actionLabel, onAction, class: className = '' }: Props = $props();
</script>

<div
	class={cn(
		'flex items-center gap-3.5 rounded-card border-[1.5px] border-card-border bg-white p-[18px]',
		className
	)}
>
	<PotPlant size={72} class="size-[72px] shrink-0" />
	<div class="flex min-w-0 flex-1 flex-col items-start gap-2">
		<p class="m-0 text-16 font-medium text-ink">{title}</p>
		{#if description}
			<p class="m-0 type-caption text-ink-2">{description}</p>
		{/if}
		{#if actionLabel}
			<Button variant="primary" size="m" onclick={onAction}>{actionLabel}</Button>
		{/if}
	</div>
</div>
