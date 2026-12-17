<script lang="ts">
	import { BottomSheet, Button, Icon, InlineBanner } from '#lib/components';
	import { cn } from '#lib/utils/cn';
	import { pwaComponentsCopy } from '../constants';

	interface Props {
		open?: boolean;
		canInstall?: boolean;
		isIos?: boolean;
		installed?: boolean;
		loading?: boolean;
		disabled?: boolean;
		error?: string;
		class?: string;
		onInstall?: () => void;
		onDone?: () => void;
	}

	let {
		open = $bindable(false),
		canInstall = false,
		isIos = false,
		installed = false,
		loading = false,
		disabled = false,
		error,
		class: className = '',
		onInstall,
		onDone
	}: Props = $props();

	const copy = pwaComponentsCopy.install;
	const steps = $derived(isIos ? copy.iosSteps : copy.androidSteps);
	function close() {
		open = false;
		onDone?.();
	}
</script>

<BottomSheet bind:open title={copy.sheetTitle} class={cn('max-h-[85dvh]', className)}>
	{#if error}
		<InlineBanner tone="danger" description={error} />
	{/if}

	{#if installed}
		<InlineBanner tone="safe" description={copy.installed} />
	{:else}
		<ol class="m-0 flex list-none flex-col gap-2 p-0">
			{#each steps as step, index (step)}
				<li class="flex items-start gap-2.5 rounded-block border border-card-border-soft bg-surface-tint p-3">
					<span class="flex size-7 shrink-0 items-center justify-center rounded-pill bg-mint-100 text-13 font-semibold text-green-700">
						{index + 1}
					</span>
					<span class="text-15 text-ink">{step}</span>
				</li>
			{/each}
		</ol>
		{#if !canInstall && !isIos}
			<InlineBanner tone="info" description={copy.unavailable} />
		{/if}
		{#if canInstall && onInstall}
			<Button
				variant="primary"
				size="l"
				full
				loading={loading}
				disabled={disabled || loading}
				onclick={() => !disabled && !loading && onInstall?.()}
			>
				<Icon name="download" size={18} strokeWidth={1.75} />
				{loading ? copy.installing : copy.install}
			</Button>
		{/if}
	{/if}

	<Button variant="tonal-green" size="m" full {disabled} onclick={close}>
		{copy.done}
	</Button>
</BottomSheet>
