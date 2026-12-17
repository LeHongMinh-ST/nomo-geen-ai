<script lang="ts">
	import EmptyState from '#lib/components/EmptyState.svelte';
	import ErrorState from '#lib/components/ErrorState.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { cn } from '#lib/utils/cn';
	import { safetyCopy } from '../constants';
	import type { FoodSafetyItem, FoodSafetySummary, SafetyStatus } from '../types';
	import FoodSafetyItemRow from './FoodSafetyItemRow.svelte';
	import SafetyStatusBadge from './SafetyStatusBadge.svelte';

	interface Props {
		items?: FoodSafetyItem[];
		summary?: FoodSafetySummary;
		title?: string;
		loading?: boolean;
		error?: string;
		onRetry?: () => void;
		onselect?: (item: FoodSafetyItem) => void;
		emptyTitle?: string;
		emptyDetail?: string;
		disabled?: boolean;
		class?: string;
	}

	let {
		items,
		summary,
		title = safetyCopy.foodSafety.title,
		loading = false,
		error,
		onRetry,
		onselect,
		emptyTitle = safetyCopy.foodSafety.emptyTitle,
		emptyDetail = safetyCopy.foodSafety.emptyDetail,
		disabled = false,
		class: className = ''
	}: Props = $props();

	const counts = $derived.by<FoodSafetySummary>(() => {
		if (summary) return summary;
		const source = items ?? [];
		return {
			safe: source.filter((item) => item.status === 'safe').length,
			waiting: source.filter((item) => item.status === 'waiting').length,
			caution: source.filter((item) => item.status === 'caution').length,
			forbidden: source.filter((item) => item.status === 'forbidden').length
		};
	});

	const statusOrder: SafetyStatus[] = ['forbidden', 'waiting', 'caution', 'safe'];
	const groups = $derived(
		statusOrder
			.map((status) => ({
				status,
				title: safetyCopy.foodSafety.groups[status],
				items: (items ?? []).filter((item) => item.status === status)
			}))
			.filter((group) => group.items.length > 0)
	);
	const showList = $derived(items !== undefined);
</script>

<section class={cn('flex flex-col gap-4', className)} aria-label={title}>
	<h2 class="type-section m-0 text-ink">{title}</h2>

	{#if loading}
		<div class="flex flex-col gap-3" role="status">
			<div class="grid grid-cols-2 gap-2">
				<Skeleton class="h-16 w-full rounded-block" />
				<Skeleton class="h-16 w-full rounded-block" />
				<Skeleton class="h-16 w-full rounded-block" />
				<Skeleton class="h-16 w-full rounded-block" />
			</div>
			<Skeleton class="h-16 w-full rounded-block" />
			<Skeleton class="h-16 w-full rounded-block" />
			<p class="m-0 type-caption text-ink-2">{safetyCopy.foodSafety.loading}</p>
		</div>
	{:else if error}
		<ErrorState
			title={safetyCopy.foodSafety.errorTitle}
			description={error}
			actionLabel={onRetry ? safetyCopy.common.retry : undefined}
			onAction={onRetry}
		/>
	{:else}
		<div class="grid grid-cols-2 gap-2">
			{#each statusOrder as status (status)}
				{@const count =
					status === 'safe'
						? counts.safe
						: status === 'waiting'
							? counts.waiting
							: status === 'caution'
								? counts.caution
								: counts.forbidden}
				<div
					class="flex items-center justify-between gap-2 rounded-block border-[1.5px] border-card-border bg-white p-3"
				>
					<SafetyStatusBadge {status} compact />
					<span class="text-20 font-semibold text-ink">{count}</span>
				</div>
			{/each}
		</div>

		{#if showList}
			{#if (items ?? []).length === 0}
				<EmptyState title={emptyTitle} description={emptyDetail} />
			{:else}
				{#each groups as group (group.status)}
					<div class="flex flex-col gap-2">
						<div class="flex items-center justify-between gap-2">
							<h3 class="m-0 text-16 font-semibold text-ink">{group.title}</h3>
							<span class="type-caption text-ink-2">
								{safetyCopy.foodSafety.countLabel(group.items.length)}
							</span>
						</div>
						<div class="flex flex-col gap-2">
							{#each group.items as item (item.id)}
								<FoodSafetyItemRow {item} {onselect} {disabled} />
							{/each}
						</div>
					</div>
				{/each}
			{/if}
		{/if}
	{/if}
</section>
