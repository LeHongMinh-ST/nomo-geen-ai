<script lang="ts">
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { cn } from '#lib/utils/cn';
	import { farmCopy } from '../constants';
	import type { WeatherAlertData } from '../types';

	interface Props {
		alert?: WeatherAlertData | null;
		loading?: boolean;
		error?: string;
		emptyMessage?: string;
		dismissible?: boolean;
		onRetry?: () => void;
		onOpen?: (alert: WeatherAlertData) => void;
		onDismiss?: (alert: WeatherAlertData) => void;
		disabled?: boolean;
		class?: string;
	}

	let {
		alert,
		loading = false,
		error,
		emptyMessage,
		dismissible = false,
		onRetry,
		onOpen,
		onDismiss,
		disabled = false,
		class: className = ''
	}: Props = $props();

	const copy = farmCopy.weatherAlert;
	const description = $derived(
		alert ? [alert.timing, alert.description].filter(Boolean).join(' · ') : undefined
	);
</script>

{#if loading}
	<div
		role="status"
		class={cn(
			'flex flex-col gap-2 rounded-card border-[1.5px] border-card-border bg-white p-4',
			className
		)}
	>
		<Skeleton class="h-5 w-1/2" />
		<Skeleton class="h-4 w-full" />
		<p class="m-0 type-caption text-ink-2">{copy.loading}</p>
	</div>
{:else if error}
	<InlineBanner
		tone="danger"
		title={copy.errorTitle}
		description={error || copy.errorDetail}
		actionLabel={onRetry ? farmCopy.common.retry : undefined}
		onAction={onRetry}
		class={className}
	/>
{:else if alert}
	<InlineBanner
		tone={alert.tone}
		title={alert.title}
		description={description}
		actionLabel={onOpen && !disabled ? copy.detailCta : undefined}
		onAction={onOpen ? () => onOpen(alert) : undefined}
		dismissible={dismissible && Boolean(onDismiss)}
		onDismiss={() => onDismiss?.(alert)}
		class={className}
	>
		{#if alert.actions && alert.actions.length > 0}
			<ul class="m-0 mt-1 flex list-none flex-col gap-1 p-0">
				{#each alert.actions as action (action)}
					<li class="flex items-start gap-1.5 type-body text-ink-2">
						<span class="mt-2 block size-1.5 shrink-0 rounded-pill bg-current" aria-hidden="true"></span>
						<span>{action}</span>
					</li>
				{/each}
			</ul>
		{/if}
	</InlineBanner>
{:else if emptyMessage}
	<InlineBanner tone="info" description={emptyMessage} class={className} />
{/if}
