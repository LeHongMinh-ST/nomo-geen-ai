<script lang="ts">
	import { cn } from '#lib/utils/cn';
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
	class={cn('flex flex-col items-start gap-2', className)}
	style="padding: 12px; border-radius: 14px; background: #F6F9F7;"
>
	<p style="margin: 0; font-size: 15px; line-height: 21px; font-weight: 500; color: #10261A">
		{title}
	</p>
	{#if description}
		<p style="margin: 0; font-size: 13px; line-height: 18px; color: #5F6F66">{description}</p>
	{/if}
	{#if actionLabel}
		<Button variant="primary" size="m" onclick={onAction}>{actionLabel}</Button>
	{/if}
</div>
