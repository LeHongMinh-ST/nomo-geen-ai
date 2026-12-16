<script lang="ts">
	import { cn } from '#lib/utils/cn';
	import Icon from './Icon.svelte';
	import type { IconName } from '#lib/icons/paths';

	interface Props {
		open?: boolean;
		message: string;
		actionLabel?: string;
		onAction?: () => void;
		duration?: number;
		icon?: IconName;
		class?: string;
	}

	let {
		open = $bindable(true),
		message,
		actionLabel,
		onAction,
		duration = 4000,
		icon = 'check',
		class: className = ''
	}: Props = $props();

	$effect(() => {
		if (!open || duration <= 0) return;
		const timer = setTimeout(() => {
			open = false;
		}, duration);
		return () => clearTimeout(timer);
	});
</script>

{#if open}
	<div
		role="status"
		aria-live="polite"
		class={cn(
			'safe-bottom-toast fixed left-1/2 z-[60] flex w-[calc(100%-40px)] max-w-[390px] -translate-x-1/2 items-center gap-2.5 rounded-pill bg-ink py-2.5 pr-2.5 pl-3.5 text-15 text-white animate-fade-in',
			className
		)}
	>
		<span
			class="flex size-[26px] shrink-0 items-center justify-center rounded-pill bg-green-leaf text-white"
		>
			<Icon name={icon} size={14} strokeWidth={3} class="text-white" />
		</span>
		<span class="min-w-0 flex-1">{message}</span>
		{#if actionLabel}
			<button
				type="button"
				class="shrink-0 bg-transparent px-2 py-1 text-15 font-medium text-toast-link"
				onclick={() => {
					onAction?.();
					open = false;
				}}
			>
				{actionLabel}
			</button>
		{/if}
	</div>
{/if}
