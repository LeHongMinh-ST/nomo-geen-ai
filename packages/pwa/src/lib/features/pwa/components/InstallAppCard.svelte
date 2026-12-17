<script lang="ts">
	import { Button, Card, Icon, InlineBanner } from '#lib/components';
	import { cn } from '#lib/utils/cn';
	import { pwaComponentsCopy } from '../constants';

	interface Props {
		canInstall?: boolean;
		installed?: boolean;
		isStandalone?: boolean;
		isIos?: boolean;
		loading?: boolean;
		disabled?: boolean;
		error?: string;
		showWhenInstalled?: boolean;
		class?: string;
		onInstall?: () => void;
		onOpenSheet?: () => void;
	}

	let {
		canInstall = false,
		installed = false,
		isStandalone = false,
		isIos = false,
		loading = false,
		disabled = false,
		error,
		showWhenInstalled = false,
		class: className = '',
		onInstall,
		onOpenSheet
	}: Props = $props();

	const copy = pwaComponentsCopy.install;
	const isInstalled = $derived(installed || isStandalone);
	const visible = $derived(showWhenInstalled || !isInstalled);
	const actionLabel = $derived(
		canInstall ? copy.install : isIos ? copy.iosHint : copy.howTo
	);
	const actionDisabled = $derived(
		disabled || loading || (canInstall ? !onInstall : !onOpenSheet)
	);

	function act() {
		if (actionDisabled) return;
		if (canInstall) onInstall?.();
		else onOpenSheet?.();
	}
</script>

{#if visible}
	<Card class={cn('flex flex-col gap-3 rounded-card p-4', className)}>
		<div class="flex items-start gap-3">
			<span class="flex size-11 shrink-0 items-center justify-center rounded-icon-tile border border-mint-200 bg-mint-50 text-green-700">
				<Icon name="download" size={22} strokeWidth={1.75} />
			</span>
			<div class="flex min-w-0 flex-1 flex-col gap-0.5">
				<h2 class="type-card-title m-0 text-ink">{copy.title}</h2>
				<p class="m-0 type-caption text-ink-2">
					{isInstalled ? copy.installed : copy.description}
				</p>
			</div>
		</div>

		{#if error}
			<InlineBanner tone="danger" description={error} />
		{/if}

		{#if isInstalled && !showWhenInstalled}
			<p class="m-0 type-caption text-green-700">{copy.standaloneNote}</p>
		{:else}
			<Button
				variant="tonal-blue"
				size="m"
				full
				loading={loading}
				disabled={actionDisabled}
				onclick={act}
			>
				{loading ? copy.installing : actionLabel}
			</Button>
		{/if}
	</Card>
{/if}
