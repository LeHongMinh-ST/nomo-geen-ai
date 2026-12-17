<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import type { BannerTone } from '#lib/components/types';
	import { captureCopy } from '../constants';
	import type { CaptureStatus } from '../types';

	interface Props {
		status?: CaptureStatus;
		tone?: BannerTone;
		message?: string;
		detail?: string;
		actionLabel?: string;
		onAction?: () => void;
		retryLabel?: string;
		onRetry?: () => void;
		cancelLabel?: string;
		oncancel?: () => void;
		viewScheduleLabel?: string;
		onViewSchedule?: () => void;
		undoLabel?: string;
		onUndo?: () => void;
		class?: string;
	}

	let {
		status,
		tone,
		message,
		detail,
		actionLabel,
		onAction,
		retryLabel = captureCopy.actions.retry,
		onRetry,
		cancelLabel = captureCopy.actions.cancel,
		oncancel,
		viewScheduleLabel = captureCopy.actions.viewSchedule,
		onViewSchedule,
		undoLabel = captureCopy.actions.undo,
		onUndo,
		class: className = ''
	}: Props = $props();

	const preset = $derived(status ? captureCopy.status[status] : undefined);
	const resolvedTone = $derived(tone ?? (preset?.tone as BannerTone | undefined) ?? 'info');
	const resolvedMessage = $derived(message ?? preset?.message ?? '');
	const resolvedDetail = $derived(detail ?? preset?.detail ?? '');
	const hasActions = $derived(
		Boolean(onRetry || oncancel || onViewSchedule || onUndo)
	);
</script>

<InlineBanner
	tone={resolvedTone}
	title={resolvedMessage}
	description={resolvedDetail}
	{actionLabel}
	{onAction}
	class={className}
>
	{#snippet children()}
		{#if hasActions}
			<div class="flex flex-wrap gap-2">
				{#if onRetry}
					<Button variant="tonal-blue" size="m" onclick={onRetry}>{retryLabel}</Button>
				{/if}
				{#if oncancel}
					<Button variant="tonal-green" size="m" onclick={oncancel}>{cancelLabel}</Button>
				{/if}
				{#if onViewSchedule}
					<Button variant="tonal-green" size="m" onclick={onViewSchedule}>{viewScheduleLabel}</Button>
				{/if}
				{#if onUndo}
					<Button variant="tonal-green" size="m" onclick={onUndo}>{undoLabel}</Button>
				{/if}
			</div>
		{/if}
	{/snippet}
</InlineBanner>
