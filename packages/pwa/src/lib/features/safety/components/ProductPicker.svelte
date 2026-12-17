<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import Chip from '#lib/components/Chip.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import SearchField from '#lib/components/SearchField.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { cn } from '#lib/utils/cn';
	import { safetyCopy } from '../constants';
	import type { ProductOption, ProductSource } from '../types';

	interface Props {
		options: ProductOption[];
		value?: string;
		source?: ProductSource;
		onSourceChange?: (source: ProductSource) => void;
		onselect?: (id: string, option: ProductOption) => void;
		onCaptureLabel?: () => void;
		onSearch?: (query: string) => void;
		loading?: boolean;
		error?: string;
		onRetry?: () => void;
		emptyText?: string;
		disabled?: boolean;
		class?: string;
	}

	let {
		options,
		value = '',
		source = 'inventory',
		onSourceChange,
		onselect,
		onCaptureLabel,
		onSearch,
		loading = false,
		error,
		onRetry,
		emptyText = safetyCopy.productPicker.empty,
		disabled = false,
		class: className = ''
	}: Props = $props();

	let query = $state('');

	const filtered = $derived.by(() => {
		if (onSearch || !query.trim()) return options;
		const needle = query.trim().toLowerCase();
		return options.filter((option) =>
			`${option.name} ${option.activeIngredient ?? ''}`.toLowerCase().includes(needle)
		);
	});

	function handleSearch(next: string) {
		query = next;
		onSearch?.(next);
	}

	function choose(option: ProductOption) {
		if (disabled) return;
		onselect?.(option.id, option);
	}
</script>

<div class={cn('flex flex-col gap-3', className)}>
	<span class="text-15 font-medium text-ink">{safetyCopy.productPicker.label}</span>

	<fieldset class="m-0 flex flex-wrap gap-2 border-0 p-0" aria-label={safetyCopy.productPicker.label}>
		{#each safetyCopy.productPicker.sources as item (item.value)}
			{@const active = source === item.value}
			<Chip
				variant="filter"
				selected={active}
				disabled={disabled}
				onclick={() => {
					if (disabled) return;
					onSourceChange?.(item.value as ProductSource);
				}}
			>
				{item.label}
			</Chip>
		{/each}
	</fieldset>

	{#if source === 'label'}
		<div class="flex flex-col gap-2 rounded-block border border-mint-200 bg-mint-50 p-3">
			<p class="m-0 type-body text-ink-2">{safetyCopy.productPicker.captureHint}</p>
			{#if onCaptureLabel}
				<Button variant="tonal-green" size="m" full disabled={disabled} onclick={onCaptureLabel}>
					<Icon name="camera" size={19} strokeWidth={1.75} />
					{safetyCopy.productPicker.captureLabel}
				</Button>
			{/if}
		</div>
	{:else}
		<SearchField
			value={query}
			placeholder={safetyCopy.productPicker.searchPlaceholder}
			ariaLabel={safetyCopy.productPicker.searchLabel}
			oninput={handleSearch}
		/>
	{/if}

	{#if loading}
		<div class="flex flex-col gap-2" role="status">
			<Skeleton class="h-16 w-full rounded-block" />
			<Skeleton class="h-16 w-full rounded-block" />
			<p class="m-0 type-caption text-ink-2">{safetyCopy.productPicker.loading}</p>
		</div>
	{:else if error}
		<InlineBanner
			tone="danger"
			description={error}
			actionLabel={onRetry ? safetyCopy.common.retry : undefined}
			onAction={onRetry}
		/>
	{:else if filtered.length === 0}
		<p class="m-0 rounded-block border border-card-border-soft bg-surface-tint p-3 type-body text-ink-2">
			{options.length === 0 ? emptyText : safetyCopy.productPicker.noMatch}
		</p>
	{:else}
		<fieldset class="m-0 flex flex-col gap-2 border-0 p-0" aria-label={safetyCopy.productPicker.label}>
			{#each filtered as option (option.id)}
				{@const selected = value === option.id}
				<button
					type="button"
					aria-pressed={selected}
					{disabled}
					class={cn(
						'flex min-h-16 w-full items-start gap-3 rounded-block border-[1.5px] p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60',
						selected
							? 'border-green-action bg-mint-50 text-green-700'
							: 'border-card-border bg-white text-ink active:bg-surface-fill'
					)}
					onclick={() => choose(option)}
				>
					<span
						class={cn(
							'flex size-10 shrink-0 items-center justify-center rounded-icon-tile-sm border',
							selected ? 'border-mint-200 bg-white text-green-700' : 'border-divider bg-mint-50 text-green-700'
						)}
					>
						<Icon name="vat-tu" size={20} strokeWidth={1.75} />
					</span>
					<span class="flex min-w-0 flex-1 flex-col gap-0.5">
						<span class="text-16 font-medium">{option.name}</span>
						{#if option.activeIngredient}
							<span class="type-caption text-ink-2">
								{safetyCopy.productPicker.activeIngredient}: {option.activeIngredient}
							</span>
						{/if}
						{#if option.dosageHint}
							<span class="type-caption text-ink-2">{option.dosageHint}</span>
						{/if}
						{#if option.withdrawalPeriod}
							<span class="type-caption text-ink-2">
								{safetyCopy.productPicker.withdrawal}: {option.withdrawalPeriod}
							</span>
						{/if}
					</span>
					{#if selected}
						<Icon name="check" size={18} strokeWidth={2.5} class="shrink-0 text-green-700" />
					{/if}
				</button>
			{/each}
		</fieldset>
	{/if}
</div>
