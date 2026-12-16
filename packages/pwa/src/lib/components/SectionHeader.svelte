<script lang="ts">
	import { cn } from '#lib/utils/cn';
	import Icon from './Icon.svelte';

	interface Props {
		title: string;
		actionLabel?: string;
		actionHref?: string;
		onAction?: () => void;
		class?: string;
	}

	let { title, actionLabel, actionHref, onAction, class: className = '' }: Props = $props();
</script>

<div class={cn('flex items-center justify-between gap-3', className)}>
	<h2 class="type-section m-0 text-ink">{title}</h2>
	{#if actionLabel}
		{#if actionHref}
			<a
				href={actionHref}
				class="inline-flex min-h-11 items-center gap-1 type-link text-ink-2 no-underline"
			>
				{actionLabel}
				<Icon name="chevrons-right" size={18} strokeWidth={1.75} />
			</a>
		{:else}
			<button
				type="button"
				class="inline-flex min-h-11 items-center gap-1 bg-transparent type-link text-ink-2"
				onclick={onAction}
			>
				{actionLabel}
				<Icon name="chevrons-right" size={18} strokeWidth={1.75} />
			</button>
		{/if}
	{/if}
</div>
