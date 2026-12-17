<script lang="ts">
	import { InlineBanner } from '#lib/components';
	import { cn } from '#lib/utils/cn';
	import { pwaComponentsCopy } from '../constants';

	interface Props {
		offline?: boolean;
		pendingCount?: number;
		syncing?: boolean;
		retrying?: boolean;
		disabled?: boolean;
		lastSyncedLabel?: string;
		forceShow?: boolean;
		class?: string;
		onRetry?: () => void;
		onOpenQueue?: () => void;
	}

	let {
		offline = false,
		pendingCount = 0,
		syncing = false,
		retrying = false,
		disabled = false,
		lastSyncedLabel,
		forceShow = false,
		class: className = '',
		onRetry,
		onOpenQueue
	}: Props = $props();

	const copy = pwaComponentsCopy.offline;
	const hasPending = $derived(pendingCount > 0);
	const visible = $derived(offline || hasPending || forceShow || syncing || retrying);
	const title = $derived(
		offline ? copy.offlineTitle : syncing || retrying ? copy.syncing : copy.onlinePendingTitle
	);
	const description = $derived.by(() => {
		const base = offline
			? copy.offlineDescription(pendingCount)
			: copy.onlinePendingDescription(pendingCount);
		return lastSyncedLabel ? `${base} ${copy.lastSynced(lastSyncedLabel)}` : base;
	});
	const actionLabel = $derived(
		offline ? (onRetry ? copy.retry : undefined) : onOpenQueue ? copy.openQueue : undefined
	);
	const action = $derived(offline ? onRetry : onOpenQueue);
</script>

{#if visible}
	<div class={cn('flex flex-col gap-1', className)}>
		<InlineBanner
			tone={offline ? 'warn' : 'info'}
			icon={offline ? 'wifi-off' : 'clock'}
			{title}
			{description}
			actionLabel={disabled ? undefined : actionLabel}
			onAction={action}
		/>
		{#if onOpenQueue && offline && !disabled}
			<button
				type="button"
				class="min-h-11 self-start rounded-pill px-2 text-15 font-medium text-blue-600"
				onclick={() => onOpenQueue?.()}
			>
				{copy.openQueue}
			</button>
		{/if}
	</div>
{/if}
