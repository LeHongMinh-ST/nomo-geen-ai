<script lang="ts">
	import BottomSheet from '#lib/components/BottomSheet.svelte';
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import SearchField from '#lib/components/SearchField.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { farmCopy } from '../constants';
	import type { UtilityGroup, UtilityShortcut } from '../types';

	interface Props {
		open?: boolean;
		items: UtilityShortcut[];
		groups: UtilityGroup[];
		title?: string;
		description?: string;
		searchable?: boolean;
		loading?: boolean;
		error?: string;
		onRetry?: () => void;
		emptyText?: string;
		onselect?: (item: UtilityShortcut) => void;
		onClose?: () => void;
		disabled?: boolean;
		class?: string;
	}

	let {
		open = $bindable(false),
		items,
		groups,
		title = farmCopy.utilities.sheetTitle,
		description = farmCopy.utilities.sheetDescription,
		searchable = true,
		loading = false,
		error,
		onRetry,
		emptyText,
		onselect,
		onClose,
		disabled = false,
		class: className = ''
	}: Props = $props();

	const copy = farmCopy.utilities;
	let query = $state('');

	$effect(() => {
		if (!open) query = '';
	});

	const filtered = $derived.by(() => {
		const needle = query.trim().toLowerCase();
		if (!needle) return items;
		return items.filter((item) =>
			`${item.label} ${item.description ?? ''}`.toLowerCase().includes(needle)
		);
	});

	const sections = $derived.by(() => {
		const known = new Set(groups.map((group) => group.id));
		const result = groups
			.map((group) => ({
				...group,
				items: filtered.filter((item) => item.groupId === group.id)
			}))
			.filter((group) => group.items.length > 0);
		const ungrouped = filtered.filter((item) => !item.groupId || !known.has(item.groupId));
		if (ungrouped.length > 0) {
			result.push({ id: '__other', label: copy.otherGroup, description: undefined, items: ungrouped });
		}
		return result;
	});

	function choose(item: UtilityShortcut) {
		if (disabled || item.disabled || !onselect) return;
		onselect(item);
		open = false;
	}

	function close() {
		if (disabled) return;
		open = false;
		onClose?.();
	}
</script>

<BottomSheet bind:open {title} {description} class={className}>
	<div class="mt-2 flex max-h-[68vh] flex-col gap-3 overflow-y-auto pr-0.5">
		{#if searchable}
			<SearchField
				bind:value={query}
				placeholder={copy.searchPlaceholder}
				ariaLabel={copy.searchLabel}
			/>
		{/if}

		{#if loading}
			<div class="flex flex-col gap-2" role="status">
				<Skeleton class="h-14 w-full rounded-block" />
				<Skeleton class="h-14 w-full rounded-block" />
				<p class="m-0 type-caption text-ink-2">{copy.loading}</p>
			</div>
		{:else if error}
			<InlineBanner
				tone="danger"
				title={copy.errorTitle}
				description={error || copy.errorDetail}
				actionLabel={onRetry ? farmCopy.common.retry : undefined}
				onAction={onRetry}
			/>
		{:else if sections.length === 0}
			<p class="m-0 rounded-block border border-card-border-soft bg-surface-tint p-3 type-body text-ink-2">
				{query.trim() ? copy.noMatch : (emptyText ?? copy.empty)}
			</p>
		{:else}
			{#each sections as section (section.id)}
				<section class="flex flex-col gap-1.5" aria-label={section.label}>
					<div class="flex items-baseline justify-between gap-2">
						<h3 class="type-card-title m-0 text-ink">{section.label}</h3>
						{#if section.description}
							<span class="type-caption text-ink-2">{section.description}</span>
						{/if}
					</div>
					<div class="flex flex-col overflow-hidden rounded-block border border-line-soft">
						{#each section.items as item, index (item.id)}
							<button
								type="button"
								disabled={disabled || item.disabled || !onselect}
								class="flex min-h-14 items-center gap-3 bg-white px-3 py-2 text-left text-ink transition-colors active:bg-surface-fill disabled:cursor-not-allowed disabled:opacity-60"
								class:border-t={index > 0}
								class:border-line-soft={index > 0}
								onclick={() => choose(item)}
							>
								<span
									class="flex size-10 shrink-0 items-center justify-center rounded-icon-tile-sm border border-divider bg-mint-50 text-green-700"
								>
									<Icon name={item.icon} size={20} strokeWidth={1.75} />
								</span>
								<span class="flex min-w-0 flex-1 flex-col">
									<span class="text-15 font-medium text-ink">{item.label}</span>
									{#if item.description}
										<span class="type-caption text-ink-2">{item.description}</span>
									{/if}
								</span>
								{#if item.badge !== undefined}
									<span
										class="inline-flex min-w-5 shrink-0 items-center justify-center rounded-pill bg-red-500 px-1.5 text-12 font-semibold text-white"
									>
										{item.badge}
									</span>
								{/if}
								<Icon name="chevron-right" size={18} strokeWidth={1.75} class="shrink-0 text-ink-2" />
							</button>
						{/each}
					</div>
				</section>
			{/each}
		{/if}

		<Button variant="tonal-green" size="m" full disabled={disabled} onclick={close}>
			{farmCopy.common.close}
		</Button>
	</div>
</BottomSheet>
