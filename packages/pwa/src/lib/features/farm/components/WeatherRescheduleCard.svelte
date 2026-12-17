<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { cn } from '#lib/utils/cn';
	import { farmCopy } from '../constants';
	import type { RescheduleProposal } from '../types';

	interface Props {
		proposal?: RescheduleProposal | null;
		loading?: boolean;
		error?: string;
		saving?: boolean;
		disabled?: boolean;
		onRetry?: () => void;
		onAccept?: (proposal: RescheduleProposal) => void;
		onKeep?: (proposal: RescheduleProposal) => void;
		class?: string;
	}

	let {
		proposal,
		loading = false,
		error,
		saving = false,
		disabled = false,
		onRetry,
		onAccept,
		onKeep,
		class: className = ''
	}: Props = $props();

	const copy = farmCopy.reminders.reschedule;
	const status = $derived(proposal?.status ?? 'proposed');
	const busy = $derived(disabled || saving);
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
{:else if !proposal}
	<p class={cn('m-0 rounded-card border border-card-border-soft bg-surface-tint p-3 type-body text-ink-2', className)}>
		{copy.empty}
	</p>
{:else if status === 'accepted'}
	<InlineBanner tone="safe" title={proposal.reminderTitle} description={copy.accepted} class={className} />
{:else if status === 'kept'}
	<InlineBanner tone="info" title={proposal.reminderTitle} description={copy.kept} class={className} />
{:else if status === 'expired'}
	<InlineBanner tone="warn" title={proposal.reminderTitle} description={copy.expired} class={className} />
{:else}
	<section
		class={cn(
			'flex flex-col gap-3 rounded-card border-[1.5px] border-orange-border bg-orange-50 p-4 text-ink',
			className
		)}
	>
		<header class="flex items-start gap-3">
			<span
				class="flex size-11 shrink-0 items-center justify-center rounded-icon-tile-sm border border-orange-border bg-weather-icon-bg text-orange-ink"
			>
				<Icon name="thoi-tiet" size={22} strokeWidth={1.75} />
			</span>
			<div class="flex min-w-0 flex-1 flex-col gap-1">
				<div class="flex flex-wrap items-center gap-2">
					<h3 class="type-card-title m-0 text-ink">{copy.title}</h3>
					<Badge tone="warn" compact icon="clock">{copy.proposalBadge}</Badge>
				</div>
				<p class="m-0 type-body text-ink-2">{proposal.reminderTitle}</p>
			</div>
		</header>

		<p class="m-0 type-body text-ink-2">{copy.explanation}</p>

		<div class="flex flex-col gap-1 rounded-block border border-orange-border bg-white p-3">
			<span class="type-caption font-medium text-ink-2">{copy.reasonLabel}</span>
			<span class="type-body text-ink">{proposal.reason}</span>
		</div>

		<dl class="m-0 grid grid-cols-2 gap-2">
			<div class="flex flex-col gap-0.5 rounded-block border border-orange-border bg-white p-2.5">
				<dt class="type-caption text-ink-2">{copy.currentLabel}</dt>
				<dd class="m-0 text-15 font-semibold text-ink">{proposal.currentTimeLabel}</dd>
			</div>
			<div class="flex flex-col gap-0.5 rounded-block border border-orange-border bg-white p-2.5">
				<dt class="type-caption text-ink-2">{copy.suggestedLabel}</dt>
				<dd class="m-0 text-15 font-semibold text-green-700">{proposal.suggestedTimeLabel}</dd>
			</div>
		</dl>

		<div class="flex flex-col gap-2">
			{#if onAccept}
				<Button
					variant="primary"
					size="l"
					full
					loading={saving}
					disabled={busy}
					onclick={() => onAccept(proposal)}
				>
					{copy.accept(proposal.suggestedTimeLabel)}
				</Button>
			{/if}
			{#if onKeep}
				<Button variant="tonal-green" size="m" full disabled={busy} onclick={() => onKeep(proposal)}>
					{copy.keep}
				</Button>
			{/if}
		</div>
	</section>
{/if}
