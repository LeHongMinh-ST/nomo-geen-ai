<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { cn } from '#lib/utils/cn';
	import { safetyCopy } from '../constants';

	interface Props {
		title?: string;
		description?: string;
		actionLabel?: string;
		onOpen?: () => void;
		disabled?: boolean;
		class?: string;
	}

	let {
		title = safetyCopy.redAlert.bannerTitle,
		description = safetyCopy.redAlert.bannerDetail,
		actionLabel = safetyCopy.redAlert.bannerAction,
		onOpen,
		disabled = false,
		class: className = ''
	}: Props = $props();
</script>

<div
	role="alert"
	aria-label={safetyCopy.redAlert.bannerRole}
	class={cn(
		'flex items-start gap-3 rounded-card border-[1.5px] border-red-border bg-red-wash p-3.5 text-ink',
		className
	)}
>
	<span class="flex size-11 shrink-0 items-center justify-center rounded-pill bg-red-500 text-white">
		<Icon name="alert-circle" size={22} strokeWidth={2.25} />
	</span>
	<div class="flex min-w-0 flex-1 flex-col gap-1.5">
		<p class="m-0 text-17 font-semibold text-red-ink">{title}</p>
		<p class="m-0 type-body text-ink-red-2">{description}</p>
		{#if onOpen}
			<Button variant="danger" size="m" disabled={disabled} onclick={onOpen}>
				{actionLabel}
			</Button>
		{/if}
	</div>
</div>
