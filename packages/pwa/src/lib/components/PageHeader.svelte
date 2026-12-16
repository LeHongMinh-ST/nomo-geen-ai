<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { IconName } from '#lib/icons/paths';
	import { cn } from '#lib/utils/cn';
	import Icon from './Icon.svelte';

	interface Props {
		title?: string;
		back?: boolean;
		backHref?: string;
		onBack?: () => void;
		backLabel?: string;
		actionIcon?: IconName;
		actionLabel?: string;
		actionHref?: string;
		onAction?: () => void;
		class?: string;
		children?: Snippet;
	}

	let {
		title,
		back = true,
		backHref,
		onBack,
		backLabel = 'Quay lại',
		actionIcon,
		actionLabel,
		actionHref,
		onAction,
		class: className = '',
		children
	}: Props = $props();

	function goBack() {
		if (onBack) onBack();
		else history.back();
	}

	const hasAction = $derived(Boolean(actionIcon || actionLabel));
</script>

<header class={cn('safe-top-header bg-header-bg px-3.5 pb-3', className)}>
	<div class="grid grid-cols-[44px_minmax(0,1fr)_44px] items-center">
		{#if back}
			{#if backHref}
				<a
					href={backHref}
					aria-label={backLabel}
					class="flex size-11 items-center justify-center rounded-pill bg-white text-ink"
				>
					<Icon name="arrow-left" size={22} strokeWidth={1.75} />
				</a>
			{:else}
				<button
					type="button"
					aria-label={backLabel}
					class="flex size-11 items-center justify-center rounded-pill bg-white text-ink"
					onclick={goBack}
				>
					<Icon name="arrow-left" size={22} strokeWidth={1.75} />
				</button>
			{/if}
		{:else}
			<span class="size-11" aria-hidden="true"></span>
		{/if}

		<h1 class="m-0 truncate text-center text-18 leading-[2.75rem] font-semibold text-ink">
			{title ?? ''}
		</h1>

		{#if hasAction}
			{#if actionHref}
				<a
					href={actionHref}
					aria-label={actionLabel ?? ''}
					class="flex size-11 items-center justify-center rounded-pill bg-white text-green-700"
				>
					<Icon name={actionIcon ?? 'plus'} size={22} strokeWidth={1.75} />
				</a>
			{:else}
				<button
					type="button"
					aria-label={actionLabel ?? ''}
					class="flex size-11 items-center justify-center rounded-pill bg-white text-green-700"
					onclick={onAction}
				>
					<Icon name={actionIcon ?? 'plus'} size={22} strokeWidth={1.75} />
				</button>
			{/if}
		{:else}
			<span class="size-11" aria-hidden="true"></span>
		{/if}
	</div>
	{#if children}
		<div class="mt-2">{@render children()}</div>
	{/if}
</header>
