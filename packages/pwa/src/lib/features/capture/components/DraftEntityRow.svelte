<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { cn } from '#lib/utils/cn';
	import type { DraftDisplayRow } from '../types';
	import FieldProvenanceBadge from './FieldProvenanceBadge.svelte';

	interface Props {
		row: DraftDisplayRow;
		editable?: boolean;
		onedit?: (bundleIndex: number) => void;
		class?: string;
	}

	let { row, editable = true, onedit, class: className = '' }: Props = $props();

	const provenanceSummary = $derived.by(() => {
		const seen = new Set<string>();
		return row.provenance
			.map((entry) => ({ source: entry.source, status: entry.status }))
			.filter((entry) => {
				const key = `${entry.source}:${entry.status ?? ''}`;
				if (seen.has(key)) return false;
				seen.add(key);
				return entry.source !== 'user_skip' || entry.status === 'deferred';
			});
	});
</script>

{#if editable && onedit}
	<button
		type="button"
		class={cn(
			'flex w-full items-start gap-3 rounded-block border border-line-soft bg-surface-tint p-3 text-left text-ink transition-colors active:bg-mint-50',
			className
		)}
		aria-label={`Sửa ${row.entityLabel}`}
		onclick={() => onedit(row.bundleIndex)}
	>
		<span class="flex min-w-0 flex-1 flex-col gap-1">
			<span class="flex items-center gap-1.5 text-15 font-semibold text-green-700">
				<span aria-hidden="true">+</span>
				{row.entityLabel}
			</span>
			<span class="flex flex-col gap-0.5 type-caption text-ink-2">
				{#each row.lines as line (line)}
					<span>{line}</span>
				{/each}
			</span>
			{#if provenanceSummary.length}
				<span class="mt-0.5 flex flex-wrap gap-1">
					{#each provenanceSummary as entry (`${entry.source}-${entry.status ?? ''}`)}
						<FieldProvenanceBadge source={entry.source} status={entry.status} />
					{/each}
				</span>
			{/if}
		</span>
		<Icon name="chevron-right" size={18} strokeWidth={1.75} class="mt-0.5 shrink-0 text-ink-2" />
	</button>
{:else}
	<div
		class={cn(
			'flex items-start gap-3 rounded-block border border-line-soft bg-surface-tint p-3 text-ink',
			className
		)}
	>
		<span class="flex min-w-0 flex-1 flex-col gap-1">
			<span class="flex items-center gap-1.5 text-15 font-semibold text-green-700">
				<span aria-hidden="true">+</span>
				{row.entityLabel}
			</span>
			<span class="flex flex-col gap-0.5 type-caption text-ink-2">
				{#each row.lines as line (line)}
					<span>{line}</span>
				{/each}
			</span>
			{#if provenanceSummary.length}
				<span class="mt-0.5 flex flex-wrap gap-1">
					{#each provenanceSummary as entry (`${entry.source}-${entry.status ?? ''}`)}
						<FieldProvenanceBadge source={entry.source} status={entry.status} />
					{/each}
				</span>
			{/if}
		</span>
	</div>
{/if}
