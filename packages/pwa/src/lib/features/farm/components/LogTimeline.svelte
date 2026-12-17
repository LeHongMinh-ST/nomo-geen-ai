<script lang="ts">
	import EmptyState from '#lib/components/EmptyState.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import SkeletonRow from '#lib/components/SkeletonRow.svelte';
	import { cn } from '#lib/utils/cn';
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

<section class={cn('flex flex-col gap-3', className)}>
	{#if title}
		<h2 class="type-section m-0 text-ink">{title}</h2>
	{/if}

	{#if offline}
		<InlineBanner tone="warn" description={farmCopy.common.offline} />
	{/if}

	{#if loading}
		<div class="flex flex-col gap-2.5">
			<SkeletonRow />
			<SkeletonRow />
			<p class="m-0 type-caption text-ink-2" role="status">{copy.loading}</p>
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
		<p class="m-0 type-caption text-ink-2">{copy.emptyAiFree}</p>
	{:else}
		<div class="flex flex-col gap-3">
			{#each groups as group (group.key)}
				<section class="flex flex-col gap-2">
					{#if group.label}
						<h3 class="m-0 type-caption font-semibold text-ink-2">{group.label}</h3>
					{/if}
					<ol class="m-0 flex list-none flex-col gap-2 p-0">
						{#each group.entries as entry, index (entry.id)}
							<li class="grid grid-cols-[14px_minmax(0,1fr)] gap-2.5">
								<span class="flex flex-col items-center" aria-hidden="true">
									<span class="mt-4 block size-2.5 shrink-0 rounded-pill bg-green-action"></span>
									{#if index < group.entries.length - 1}
										<span class="block w-px min-h-4 flex-1 bg-line"></span>
									{/if}
								</span>
								<LogEntryRow {entry} onselect={onSelect} onAdjust={onAdjust} {disabled} />
							</li>
						{/each}
					</ol>
				</section>
			{/each}
		</div>
	{/if}
</section>
