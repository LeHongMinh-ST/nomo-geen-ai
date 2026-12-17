<script lang="ts">
	import EmptyState from '#lib/components/EmptyState.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import SectionHeader from '#lib/components/SectionHeader.svelte';
	import SkeletonRow from '#lib/components/SkeletonRow.svelte';
	import { cn } from '#lib/utils/cn';
	import { farmCopy } from '../constants';
	import type { HarvestUpcomingItem } from '../types';
	import HarvestUpcomingRow from './HarvestUpcomingRow.svelte';

	interface Props {
		items: HarvestUpcomingItem[];
		title?: string;
		subtitle?: string;
		actionLabel?: string;
		loading?: boolean;
		error?: string;
		onRetry?: () => void;
		onselect?: (item: HarvestUpcomingItem) => void;
		onViewAll?: () => void;
		emptyTitle?: string;
		emptyDescription?: string;
		disabled?: boolean;
		class?: string;
	}

	let {
		items,
		title = farmCopy.harvest.title,
		subtitle = farmCopy.harvest.subtitle,
		actionLabel,
		loading = false,
		error,
		onRetry,
		onselect,
		onViewAll,
		emptyTitle = farmCopy.harvest.emptyTitle,
		emptyDescription = farmCopy.harvest.emptyDescription,
		disabled = false,
		class: className = ''
	}: Props = $props();

	const copy = farmCopy.harvest;
</script>

<section class={cn('flex flex-col gap-3', className)}>
	<div class="flex flex-col gap-1">
		<SectionHeader title={title} {actionLabel} onAction={onViewAll} />
		{#if subtitle}
			<p class="m-0 type-caption text-ink-2">{subtitle}</p>
		{/if}
	</div>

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
	{:else if items.length === 0}
		<EmptyState title={emptyTitle} description={emptyDescription} />
	{:else}
		<ul class="m-0 flex list-none flex-col gap-2.5 p-0">
			{#each items as item (item.id)}
				<li>
					<HarvestUpcomingRow
						{item}
						{onselect}
						disabled={disabled || item.disabled}
					/>
				</li>
			{/each}
		</ul>
	{/if}
</section>
