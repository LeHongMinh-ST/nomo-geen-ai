<script lang="ts">
	import { Button, Card, Icon, InlineBanner } from '#lib/components';
	import { cn } from '#lib/utils/cn';
	import { notificationComponentsCopy } from '../constants';
	import type { NotificationPermissionState } from '../types';

	interface Props {
		state?: NotificationPermissionState;
		loading?: boolean;
		disabled?: boolean;
		error?: string;
		class?: string;
		onEnable?: () => void;
		onDismiss?: () => void;
	}

	let {
		state = 'default',
		loading = false,
		disabled = false,
		error,
		class: className = '',
		onEnable,
		onDismiss
	}: Props = $props();

	const copy = notificationComponentsCopy.permission;
</script>

<Card class={cn('flex flex-col gap-3 rounded-card p-4', className)}>
	<div class="flex items-start gap-3">
		<span class="flex size-11 shrink-0 items-center justify-center rounded-icon-tile border border-mint-200 bg-mint-50 text-green-700">
			<Icon name="thong-bao" size={22} strokeWidth={1.75} />
		</span>
		<div class="flex min-w-0 flex-1 flex-col gap-0.5">
			<h2 class="type-card-title m-0 text-ink">{copy.title}</h2>
			{#if state === 'default'}
				<p class="m-0 type-caption text-ink-2">{copy.defaultText}</p>
			{:else if state === 'granted'}
				<p class="m-0 type-caption text-ink-2">{copy.grantedTitle}</p>
			{:else if state === 'denied'}
				<p class="m-0 type-caption text-ink-2">{copy.deniedTitle}</p>
			{:else}
				<p class="m-0 type-caption text-ink-2">{copy.unsupportedTitle}</p>
			{/if}
		</div>
	</div>

	{#if error}
		<InlineBanner tone="danger" description={error} />
	{/if}

	{#if state === 'default'}
		<InlineBanner tone="info" description={copy.defaultNote} />
		<div class="flex flex-wrap gap-2">
			<Button
				variant="primary"
				size="m"
				loading={loading}
				disabled={disabled || !onEnable}
				onclick={() => !disabled && !loading && onEnable?.()}
			>
				{loading ? copy.enabling : copy.enable}
			</Button>
			{#if onDismiss}
				<Button variant="tonal-green" size="m" disabled={disabled || loading} onclick={() => onDismiss?.()}>
					{copy.notNow}
				</Button>
			{/if}
		</div>
	{:else if state === 'granted'}
		<InlineBanner tone="safe" description={copy.grantedText} />
	{:else if state === 'denied'}
		<InlineBanner tone="warn" description={copy.deniedText} />
		{#if onEnable}
			<Button
				variant="tonal-green"
				size="m"
				disabled={disabled || loading}
				loading={loading}
				onclick={() => !disabled && !loading && onEnable?.()}
			>
				{copy.retry}
			</Button>
		{/if}
	{:else}
		<InlineBanner tone="info" description={copy.unsupportedText} />
	{/if}
</Card>
