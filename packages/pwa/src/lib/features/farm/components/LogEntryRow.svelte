<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { farmCopy } from '../constants';
	import type { LogEntry } from '../types';

	interface Props {
		entry: LogEntry;
		onselect?: (entry: LogEntry) => void;
		onAdjust?: (entry: LogEntry) => void;
		disabled?: boolean;
		last?: boolean;
		class?: string;
	}

	let {
		entry,
		onselect,
		onAdjust,
		disabled = false,
		last = false,
		class: className = ''
	}: Props = $props();

	const copy = farmCopy.journal;
	const sourceLabel = $derived(copy.sources[entry.source]);
	const sourceIcon = $derived(copy.sourceIcons[entry.source]);
	const eventIcon = $derived(copy.kindIcons[entry.kind]);
	const metaPill =
		'inline-flex; align-items: center; gap: 4px; border-radius: 999px; padding: 1px 8px; font-size: 12px; line-height: 18px;';
</script>

{#snippet body()}
	<span
		style="width: 40px; height: 40px; border-radius: 12px; background: #FFFFFF; box-shadow: inset 0 0 0 1.5px #D6EEDC; display: flex; align-items: center; justify-content: center; flex-shrink: 0; color: #1B7A34"
	>
		<Icon name={eventIcon} size={20} strokeWidth={1.8} />
	</span>
	<span style="display: flex; min-width: 0; flex: 1; flex-direction: column; gap: 2px">
		<span style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">
			<span style="font-size: 16px; line-height: 22px; font-weight: 500; color: #10261A">{entry.title}</span>
			{#if entry.targetName}
				<span style="font-size: 13px; color: #5F6F66">{entry.targetName}</span>
			{/if}
		</span>

		{#if entry.detail}
			<span style="font-size: 13px; line-height: 18px; color: #5F6F66">{entry.detail}</span>
		{/if}

		<span style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px">
			<span style="{metaPill} background: #F1F5F2; color: #5F6F66">
				<Icon name={sourceIcon} size={13} strokeWidth={1.75} />
				{copy.sourceLabel}: {sourceLabel}
			</span>
			{#if entry.aiChecked}
				<span style="{metaPill} background: #E4F5E8; color: #1B7A34; font-weight: 600">
					<Icon name="an-toan" size={13} strokeWidth={1.75} />
					{copy.aiChecked(entry.aiVerdict)}
				</span>
			{/if}
			{#if entry.overrodeWarning}
				<span style="{metaPill} background: #FFF6E0; color: #7A5200; font-weight: 600">
					<Icon name="alert-dot" size={13} strokeWidth={2} />
					{copy.overrodeWarning}
				</span>
			{/if}
			{#if entry.adjustsEntryId}
				<span style="{metaPill} background: #EAF3FC; color: #0A6FC2; font-weight: 600">
					<Icon name="history" size={13} strokeWidth={1.75} />
					{copy.adjustmentBadge}
				</span>
			{/if}
			{#if entry.syncState === 'pending'}
				<span style="display: inline-flex; align-items: center; gap: 4px; font-size: 13px; color: #0A6FC2">
					<Icon name="wifi-off" size={13} strokeWidth={1.75} />
					{farmCopy.common.syncPending}
				</span>
			{:else if entry.syncState === 'failed'}
				<span style="display: inline-flex; align-items: center; gap: 4px; font-size: 13px; color: #B42318">
					<Icon name="alert-circle" size={13} strokeWidth={2} />
					{farmCopy.common.syncFailed}
				</span>
			{/if}
		</span>

		<span style="display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; font-size: 13px; line-height: 18px; color: #5F6F66">
			<span>{entry.occurredAtLabel}</span>
			{#if entry.authorName}
				<span>· {entry.authorName}</span>
			{/if}
			{#if entry.cost !== undefined && entry.cost !== null}
				<span>· {copy.costLabel(entry.cost)}</span>
			{/if}
		</span>

		{#if entry.adjustmentReason}
			<span style="font-size: 13px; color: #5F6F66">
				{copy.adjustmentReason}: {entry.adjustmentReason}
			</span>
		{/if}
		{#if entry.note}
			<span style="font-size: 13px; color: #5F6F66">{entry.note}</span>
		{/if}

		{#if entry.photoUrl}
			<img
				src={entry.photoUrl}
				alt={entry.photoAlt ?? entry.title}
				style="margin-top: 4px; height: 80px; width: 112px; border-radius: 12px; border: 1px solid #D6EEDC; object-fit: cover"
			/>
		{/if}
	</span>
{/snippet}

<article
	class={className}
	data-source={entry.source}
	data-sync-state={entry.syncState ?? 'synced'}
	style="display: flex; flex-direction: column; gap: 8px; padding: 11px 0; {last
		? ''
		: 'border-bottom: 1px solid #EEF3EF;'} text-align: left"
>
	{#if onselect}
		<button
			type="button"
			{disabled}
			class="ng-btn"
			style="display: flex; width: 100%; align-items: flex-start; gap: 12px; text-align: left; opacity: {disabled
				? 0.6
				: 1}"
			onclick={() => {
				if (disabled) return;
				onselect(entry);
			}}
		>
			{@render body()}
		</button>
	{:else}
		<div style="display: flex; align-items: flex-start; gap: 12px">
			{@render body()}
		</div>
	{/if}

	{#if onAdjust}
		<div style="display: flex; justify-content: flex-end">
			<Button variant="tonal-green" size="m" {disabled} onclick={() => onAdjust(entry)}>
				<Icon name="history" size={17} strokeWidth={1.75} />
				{copy.adjustAction}
			</Button>
		</div>
	{/if}
</article>
