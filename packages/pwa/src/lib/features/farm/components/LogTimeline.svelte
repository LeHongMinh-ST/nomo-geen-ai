<script lang="ts">
	import EmptyState from '#lib/components/EmptyState.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import SkeletonRow from '#lib/components/SkeletonRow.svelte';
	import { farmCopy } from '../constants';
	import type { LogEntry } from '../types';
	import LogEntryRow from './LogEntryRow.svelte';

	interface Props {
		entries: LogEntry[];
		title?: string;
		loading?: boolean;
		error?: string;
		onRetry?: () => void;
		offline?: boolean;
		onSelect?: (entry: LogEntry) => void;
		onAdjust?: (entry: LogEntry) => void;
		emptyTitle?: string;
		emptyDescription?: string;
		groupByDate?: boolean;
		disabled?: boolean;
		class?: string;
	}

	let {
		entries,
		title = farmCopy.journal.title,
		loading = false,
		error,
		onRetry,
		offline = false,
		onSelect,
		onAdjust,
		emptyTitle = farmCopy.journal.emptyTitle,
		emptyDescription = farmCopy.journal.emptyDescription,
		groupByDate = true,
		disabled = false,
		class: className = ''
	}: Props = $props();

	const copy = farmCopy.journal;

	const groups = $derived.by(() => {
		if (!groupByDate) return [{ key: 'all', label: undefined as string | undefined, entries }];
		const result: Array<{ key: string; label?: string; entries: LogEntry[] }> = [];
		for (const entry of entries) {
			const label = entry.dateGroupLabel;
			const last = result[result.length - 1];
			if (last && (last.label ?? '') === (label ?? '')) {
				last.entries.push(entry);
			} else {
				result.push({ key: `${label ?? 'none'}-${result.length}`, label, entries: [entry] });
			}
		}
		return result;
	});
</script>

<section class={className} style="display: flex; flex-direction: column; gap: 8px">
	{#if title}
		<h3 style="margin: 0; font-size: 15px; line-height: 22px; font-weight: 600; color: #10261A">
			{title}
		</h3>
	{/if}

	{#if offline}
		<InlineBanner tone="warn" description={farmCopy.common.offline} />
	{/if}

	{#if loading}
		<div style="display: flex; flex-direction: column; gap: 10px">
			<SkeletonRow />
			<SkeletonRow />
			<p style="margin: 0; font-size: 13px; color: #5F6F66" role="status">{copy.loading}</p>
		</div>
	{:else if error}
		<InlineBanner
			tone="danger"
			title={copy.errorTitle}
			description={error || copy.errorDetail}
			actionLabel={onRetry ? farmCopy.common.retry : undefined}
			onAction={onRetry}
		/>
	{:else if entries.length === 0}
		<EmptyState title={emptyTitle} description={emptyDescription} />
		<p style="margin: 0; font-size: 13px; color: #5F6F66">{copy.emptyAiFree}</p>
	{:else}
		<div style="display: flex; flex-direction: column; gap: 4px">
			{#each groups as group (group.key)}
				<section style="display: flex; flex-direction: column">
					{#if group.label}
						<h4 style="margin: 4px 0 0; font-size: 13px; font-weight: 600; color: #5F6F66">
							{group.label}
						</h4>
					{/if}
					<ol style="margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column">
						{#each group.entries as entry, index (entry.id)}
							<li>
								<LogEntryRow
									{entry}
									onselect={onSelect}
									{onAdjust}
									{disabled}
									last={index === group.entries.length - 1}
								/>
							</li>
						{/each}
					</ol>
				</section>
			{/each}
		</div>
	{/if}
</section>
