<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { cn } from '#lib/utils/cn';
	import { farmCopy } from '../constants';
	import type { LogEntry } from '../types';

	interface Props {
		entry: LogEntry;
		onselect?: (entry: LogEntry) => void;
		onAdjust?: (entry: LogEntry) => void;
		disabled?: boolean;
		class?: string;
	}

	let { entry, onselect, onAdjust, disabled = false, class: className = '' }: Props = $props();

	const copy = farmCopy.journal;
	const sourceLabel = $derived(copy.sources[entry.source]);
	const sourceIcon = $derived(copy.sourceIcons[entry.source]);
	const eventIcon = $derived(copy.kindIcons[entry.kind]);
</script>

{#snippet body()}
	<span
		class="flex size-11 shrink-0 items-center justify-center rounded-icon-tile-sm border border-divider bg-mint-50 text-green-700"
	>
		<Icon name={eventIcon} size={21} strokeWidth={1.75} />
	</span>
	<span class="flex min-w-0 flex-1 flex-col gap-1">
		<span class="flex flex-wrap items-center gap-x-2 gap-y-1">
			<span class="text-15 font-medium text-ink">{entry.title}</span>
			{#if entry.targetName}
				<span class="type-caption text-ink-2">{entry.targetName}</span>
			{/if}
		</span>

		{#if entry.detail}
			<span class="type-body text-ink-2">{entry.detail}</span>
		{/if}

		<span class="flex flex-wrap items-center gap-1.5">
			<span
				class="inline-flex items-center gap-1 rounded-pill bg-surface-fill px-2 py-0.5 text-12 text-ink-2"
			>
				<Icon name={sourceIcon} size={13} strokeWidth={1.75} />
				{copy.sourceLabel}: {sourceLabel}
			</span>
			{#if entry.aiChecked}
				<span
					class="inline-flex items-center gap-1 rounded-pill bg-mint-100 px-2 py-0.5 text-12 font-medium text-green-700"
				>
					<Icon name="an-toan" size={13} strokeWidth={1.75} />
					{copy.aiChecked(entry.aiVerdict)}
				</span>
			{/if}
			{#if entry.overrodeWarning}
				<span
					class="inline-flex items-center gap-1 rounded-pill bg-yellow-50 px-2 py-0.5 text-12 font-medium text-yellow-ink"
				>
					<Icon name="alert-dot" size={13} strokeWidth={2} />
					{copy.overrodeWarning}
				</span>
			{/if}
			{#if entry.adjustsEntryId}
				<span
					class="inline-flex items-center gap-1 rounded-pill bg-blue-50 px-2 py-0.5 text-12 font-medium text-blue-600"
				>
					<Icon name="history" size={13} strokeWidth={1.75} />
					{copy.adjustmentBadge}
				</span>
			{/if}
			{#if entry.syncState === 'pending'}
				<span class="inline-flex items-center gap-1 type-caption text-blue-600">
					<Icon name="wifi-off" size={13} strokeWidth={1.75} />
					{farmCopy.common.syncPending}
				</span>
			{:else if entry.syncState === 'failed'}
				<span class="inline-flex items-center gap-1 type-caption text-red-ink">
					<Icon name="alert-circle" size={13} strokeWidth={2} />
					{farmCopy.common.syncFailed}
				</span>
			{/if}
		</span>

		<span class="flex flex-wrap items-center gap-x-2 gap-y-0.5 type-caption text-ink-2">
			<span>{entry.occurredAtLabel}</span>
			{#if entry.authorName}
				<span>· {entry.authorName}</span>
			{/if}
			{#if entry.cost !== undefined && entry.cost !== null}
				<span>· {copy.costLabel(entry.cost)}</span>
			{/if}
		</span>

		{#if entry.adjustmentReason}
			<span class="type-caption text-ink-2">
				{copy.adjustmentReason}: {entry.adjustmentReason}
			</span>
		{/if}
		{#if entry.note}
			<span class="type-caption text-ink-2">{entry.note}</span>
		{/if}

		{#if entry.photoUrl}
			<img
				src={entry.photoUrl}
				alt={entry.photoAlt ?? entry.title}
				class="mt-1 h-20 w-28 rounded-thumb border border-divider object-cover"
			/>
		{/if}
	</span>
{/snippet}

<article
	class={cn(
		'flex flex-col gap-2 rounded-block border-[1.5px] border-card-border bg-white p-3 text-left',
		className
	)}
	data-source={entry.source}
	data-sync-state={entry.syncState ?? 'synced'}
>
	{#if onselect}
		<button
			type="button"
			{disabled}
			class="flex w-full items-start gap-3 bg-transparent text-left disabled:cursor-not-allowed disabled:opacity-60"
			onclick={() => {
				if (disabled) return;
				onselect(entry);
			}}
		>
			{@render body()}
		</button>
	{:else}
		<div class="flex items-start gap-3">
			{@render body()}
		</div>
	{/if}

	{#if onAdjust}
		<div class="flex justify-end">
			<Button variant="tonal-green" size="m" {disabled} onclick={() => onAdjust(entry)}>
				<Icon name="history" size={17} strokeWidth={1.75} />
				{copy.adjustAction}
			</Button>
		</div>
	{/if}
</article>
