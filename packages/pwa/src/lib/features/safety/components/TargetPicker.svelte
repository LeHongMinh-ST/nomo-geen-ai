<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import SearchField from '#lib/components/SearchField.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { cn } from '#lib/utils/cn';
	import { safetyCopy } from '../constants';
	import type { TargetOption } from '../types';

	interface Props {
		options: TargetOption[];
		value?: string;
		onselect?: (id: string, option: TargetOption) => void;
		label?: string;
		searchable?: boolean;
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
		onselect,
		label = safetyCopy.targetPicker.label,
		searchable = true,
		onSearch,
		loading = false,
		error,
		onRetry,
		emptyText = safetyCopy.targetPicker.empty,
		disabled = false,
		class: className = ''
	}: Props = $props();

	let query = $state('');

	const filtered = $derived.by(() => {
		if (onSearch || !query.trim()) return options;
		const needle = query.trim().toLowerCase();
		return options.filter((option) =>
			`${option.name} ${option.subtitle ?? ''} ${option.stage ?? ''}`.toLowerCase().includes(needle)
		);
	});

	function handleSearch(next: string) {
		query = next;
		onSearch?.(next);
	}

	function choose(option: TargetOption) {
		if (disabled) return;
		onselect?.(option.id, option);
	}
</script>

<div class={cn('flex flex-col gap-3', className)}>
	<span class="text-15 font-medium text-ink">{label}</span>

	{#if searchable}
		<SearchField
			value={query}
			placeholder={safetyCopy.targetPicker.searchPlaceholder}
			ariaLabel={safetyCopy.targetPicker.searchLabel}
			oninput={handleSearch}
		/>
	{/if}

	{#if loading}
		<div class="flex flex-col gap-2" role="status">
			<Skeleton class="h-14 w-full rounded-block" />
			<Skeleton class="h-14 w-full rounded-block" />
			<p class="m-0 type-caption text-ink-2">{safetyCopy.targetPicker.loading}</p>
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
			{options.length === 0 ? emptyText : safetyCopy.targetPicker.noMatch}
		</p>
	{:else}
		<fieldset class="m-0 flex flex-col gap-2 border-0 p-0" aria-label={label}>
			{#each filtered as option (option.id)}
				{@const selected = value === option.id}
				<button
					type="button"
					aria-pressed={selected}
					{disabled}
					class={cn(
						'flex min-h-14 w-full items-center gap-3 rounded-block border-[1.5px] px-3 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60',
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
						<Icon name={option.icon ?? 'trong-trot'} size={20} strokeWidth={1.75} />
					</span>
					<span class="flex min-w-0 flex-1 flex-col gap-0.5">
						<span class="truncate text-16 font-medium">{option.name}</span>
						{#if option.subtitle || option.stage}
							<span class="type-caption truncate text-ink-2">
								{[option.subtitle, option.stage].filter(Boolean).join(' · ')}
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
