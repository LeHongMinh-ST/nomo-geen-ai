<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import ProgressBar from '#lib/components/ProgressBar.svelte';
	import ProgressSteps from '#lib/components/ProgressSteps.svelte';
	import type { ProgressStep } from '#lib/components/types';
	import { cn } from '#lib/utils/cn';
	import { cameraCopy } from '../constants';

	interface Props {
		steps?: ProgressStep[];
		activeStep?: number;
		progress?: number;
		previewUrl?: string;
		previewAlt?: string;
		offline?: boolean;
		error?: string;
		queued?: boolean;
		busy?: boolean;
		disabled?: boolean;
		onCancel?: () => void;
		onRetry?: () => void;
		onQueueOffline?: () => void;
		onUndoQueue?: () => void;
		class?: string;
	}

	let {
		steps,
		activeStep = 0,
		progress,
		previewUrl,
		previewAlt,
		offline = false,
		error,
		queued = false,
		busy = false,
		disabled = false,
		onCancel,
		onRetry,
		onQueueOffline,
		onUndoQueue,
		class: className = ''
	}: Props = $props();

	const resolvedSteps = $derived.by<ProgressStep[]>(() => {
		if (steps?.length) return steps;
		const labels = cameraCopy.analysis.steps;
		return labels.map((label, index) => ({
			label,
			status: index < activeStep ? 'done' : index === activeStep ? 'active' : 'pending'
		}));
	});
	const derivedProgress = $derived.by(() => {
		const total = Math.max(1, resolvedSteps.length);
		const clamped = Math.max(0, Math.min(total - 1, activeStep));
		return Math.round(((clamped + 0.5) / total) * 100);
	});
	const progressValue = $derived(progress ?? derivedProgress);
	const hasConnectionIssue = $derived(Boolean(error) || offline);
	const scanning = $derived(!queued && !hasConnectionIssue);
</script>

<article
	aria-busy={!queued && !hasConnectionIssue ? 'true' : undefined}
	class={cn(
		'flex flex-col overflow-hidden rounded-card border-[1.5px] border-card-border bg-white text-ink',
		className
	)}
>
	<div class="relative h-60 w-full overflow-hidden bg-gradient-camera">
		{#if previewUrl}
			<img
				src={previewUrl}
				alt={previewAlt ?? cameraCopy.analysis.scanAlt}
				class="absolute inset-0 size-full object-cover"
			/>
		{:else}
			<div class="absolute inset-0 flex items-center justify-center" aria-hidden="true">
				<Icon name="camera" size={42} strokeWidth={1.25} class="text-white/35" />
			</div>
		{/if}
		<div class="pointer-events-none absolute inset-0 bg-mint-50/40" aria-hidden="true"></div>
		<div
			class="pointer-events-none absolute inset-0 flex items-center justify-center"
			aria-hidden="true"
		>
			<div class="flex size-28 items-center justify-center rounded-card border-2 border-dashed border-white/75">
				<Icon name="leaf" size={36} strokeWidth={1.35} class="text-white/80" />
			</div>
		</div>
		{#if scanning}
			<span class="scanline animate-scan absolute inset-x-0 h-[2px]" aria-hidden="true"></span>
		{/if}
		<div class="absolute inset-x-0 top-3 flex justify-center">
			<span class="rounded-pill bg-black/40 px-3 py-1 text-13 font-medium text-white">
				{cameraCopy.analysis.title}
			</span>
		</div>
	</div>

	<div class="flex flex-col gap-3 p-4">
		<div class="flex flex-col gap-1">
			<h3 class="type-card-title m-0 text-ink">{cameraCopy.analysis.title}</h3>
			<p class="m-0 type-caption text-ink-2">{cameraCopy.analysis.subtitle}</p>
		</div>

		<ProgressBar
			value={progressValue}
			label={cameraCopy.analysis.progressLabel}
			showValue
			tone={hasConnectionIssue ? 'orange' : 'green'}
		/>

		<ProgressSteps steps={resolvedSteps} />

		{#if queued}
			<InlineBanner
				tone="safe"
				title={cameraCopy.analysis.queuedTitle}
				description={cameraCopy.analysis.queuedDetail}
				actionLabel={onUndoQueue ? cameraCopy.analysis.undo : undefined}
				onAction={onUndoQueue}
			/>
		{:else if hasConnectionIssue}
			<InlineBanner
				tone="warn"
				title={offline ? cameraCopy.analysis.offlineTitle : cameraCopy.analysis.networkErrorTitle}
				description={
					offline
						? cameraCopy.analysis.offlineDetail
						: (error ?? cameraCopy.analysis.networkErrorDetail)
				}
			/>
			<div class="flex flex-col gap-2">
				<Button
					variant="primary"
					size="l"
					full
					disabled={disabled || busy}
					onclick={onQueueOffline}
				>
					{cameraCopy.analysis.queue}
				</Button>
				{#if onRetry}
					<Button variant="tonal-blue" size="m" full disabled={disabled || busy} onclick={onRetry}>
						{cameraCopy.analysis.retry}
					</Button>
				{/if}
			</div>
		{/if}

		{#if onCancel && !queued}
			<Button
				variant="tonal-green"
				size="l"
				full
				loading={busy}
				disabled={disabled}
				onclick={onCancel}
			>
				{busy ? cameraCopy.analysis.cancelling : cameraCopy.analysis.cancel}
			</Button>
		{/if}
	</div>
</article>
