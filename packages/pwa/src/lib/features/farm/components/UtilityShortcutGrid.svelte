<script lang="ts">
	import Chip from '#lib/components/Chip.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { cn } from '#lib/utils/cn';
	import { farmCopy } from '../constants';
	import type { UtilityGroup, UtilityShortcut } from '../types';

	interface Props {
		items: UtilityShortcut[];
		groups?: UtilityGroup[];
		activeGroup?: string;
		maxVisible?: number;
		title?: string;
		onSelect?: (item: UtilityShortcut) => void;
		onOpenAll?: () => void;
		onGroupSelect?: (groupId: string) => void;
		loading?: boolean;
		error?: string;
		onRetry?: () => void;
		emptyText?: string;
		disabled?: boolean;
		class?: string;
	}

	let {
		items,
		groups = [],
		activeGroup = $bindable('all'),
		maxVisible = 11,
		title = farmCopy.utilities.title,
		onSelect,
		onOpenAll,
		onGroupSelect,
		loading = false,
		error,
		onRetry,
		emptyText,
		disabled = false,
		class: className = ''
	}: Props = $props();

	const copy = farmCopy.utilities;

	const visibleItems = $derived.by(() => {
		const filtered =
			groups.length > 0 && activeGroup !== 'all'
				? items.filter((item) => item.groupId === activeGroup)
				: items;
		return maxVisible > 0 ? filtered.slice(0, maxVisible) : filtered;
	});

	function chooseGroup(groupId: string) {
		if (disabled) return;
		activeGroup = groupId;
		onGroupSelect?.(groupId);
	}
</script>

<section class={cn('flex flex-col gap-3', className)}>
	{#if title}
		<h2 class="type-section m-0 text-ink">{title}</h2>
	{/if}

	{#if groups.length > 1}
		<fieldset class="m-0 flex flex-wrap gap-2 border-0 p-0" aria-label={copy.groupFilterLabel}>
			<Chip
				variant="filter"
				selected={activeGroup === 'all'}
				{disabled}
				onclick={() => chooseGroup('all')}
			>
				{farmCopy.common.domains.all}
			</Chip>
			{#each groups as group (group.id)}
				<Chip
					variant="filter"
					selected={activeGroup === group.id}
					{disabled}
					onclick={() => chooseGroup(group.id)}
				>
					{group.label}
				</Chip>
			{/each}
		</fieldset>
	{/if}

	{#if loading}
		<div role="status" class="grid grid-cols-4 gap-2.5">
			{#each Array.from({ length: 8 }, (_, index) => index) as index (index)}
				<div class="flex flex-col items-center gap-1.5 rounded-block border border-line-soft p-2">
					<Skeleton class="size-11 rounded-icon-tile-sm" />
					<Skeleton class="h-3 w-12" />
				</div>
			{/each}
			<p class="col-span-4 m-0 type-caption text-ink-2">{copy.loading}</p>
		</div>
	{:else if error}
		<InlineBanner
			tone="danger"
			title={copy.errorTitle}
			description={error || copy.errorDetail}
			actionLabel={onRetry ? farmCopy.common.retry : undefined}
			onAction={onRetry}
		/>
	{:else if visibleItems.length === 0}
		<p class="m-0 rounded-block border border-card-border-soft bg-surface-tint p-3 type-body text-ink-2">
			{emptyText ?? copy.empty}
		</p>
	{:else}
		<div class="grid grid-cols-4 gap-2.5">
			{#each visibleItems as item (item.id)}
				<button
					type="button"
					aria-label={item.badge !== undefined ? `${item.label} — ${copy.badgeLabel(item.badge)}` : undefined}
					disabled={disabled || item.disabled}
					class="relative flex min-h-[80px] flex-col items-center justify-center gap-1.5 rounded-block border border-line-soft bg-white p-2 text-ink transition-colors active:bg-surface-fill disabled:cursor-not-allowed disabled:opacity-60"
					onclick={() => {
						if (disabled || item.disabled) return;
						onSelect?.(item);
					}}
				>
					<span
						class="flex size-11 shrink-0 items-center justify-center rounded-icon-tile-sm border border-divider bg-mint-50 text-green-700"
					>
						<Icon name={item.icon} size={22} strokeWidth={1.75} />
					</span>
					<span class="text-13 leading-[16px] font-medium text-center text-ink">{item.label}</span>
					{#if item.badge !== undefined}
						<span
							class="absolute top-1 right-1 inline-flex min-w-4 items-center justify-center rounded-pill bg-red-500 px-1 text-12 leading-4 font-semibold text-white"
						>
							{item.badge}
						</span>
					{/if}
				</button>
			{/each}

			{#if onOpenAll}
				<button
					type="button"
					aria-label={copy.allHint}
					{disabled}
					class="flex min-h-[80px] flex-col items-center justify-center gap-1.5 rounded-block border border-mint-200 bg-mint-50 p-2 text-ink transition-colors active:bg-mint-100 disabled:cursor-not-allowed disabled:opacity-60"
					onclick={() => {
						if (disabled) return;
						onOpenAll();
					}}
				>
					<span
						class="flex size-11 shrink-0 items-center justify-center rounded-icon-tile-sm border border-mint-200 bg-white text-green-700"
					>
						<Icon name="tien-ich" size={22} strokeWidth={1.75} />
					</span>
					<span class="text-13 leading-[16px] font-medium">{copy.all}</span>
				</button>
			{/if}
		</div>
	{/if}
</section>
