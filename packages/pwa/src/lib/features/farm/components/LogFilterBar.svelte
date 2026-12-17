<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import Chip from '#lib/components/Chip.svelte';
	import SearchField from '#lib/components/SearchField.svelte';
	import { cn } from '#lib/utils/cn';
	import { farmCopy } from '../constants';
	import type { LogEventKind, LogFilterValue, LogSource } from '../types';

	interface Props {
		search?: string;
		kind?: string;
		source?: LogSource | 'all';
		kindOptions?: Array<{ value: string; label: string }>;
		resultCount?: number;
		totalCount?: number;
		loading?: boolean;
		disabled?: boolean;
		onchange?: (value: LogFilterValue) => void;
		class?: string;
	}

	let {
		search = $bindable(''),
		kind = $bindable('all'),
		source = $bindable<LogSource | 'all'>('all'),
		kindOptions,
		resultCount,
		totalCount,
		loading = false,
		disabled = false,
		onchange,
		class: className = ''
	}: Props = $props();

	const copy = farmCopy.journal;
	const defaultKinds: LogEventKind[] = [
		'water',
		'fertilize',
		'spray',
		'feed',
		'egg',
		'vaccine',
		'medicine',
		'harvest'
	];
	const resolvedKindOptions = $derived(
		kindOptions ??
			defaultKinds.map((value) => ({ value, label: copy.kindLabels[value] }))
	);
	const sourceOptions: Array<{ value: LogSource | 'all'; label: string }> = [
		{ value: 'all', label: copy.allSources },
		{ value: 'auto', label: copy.sources.auto },
		{ value: 'voice', label: copy.sources.voice },
		{ value: 'manual', label: copy.sources.manual }
	];
	const hasActiveFilter = $derived(
		search.trim().length > 0 || kind !== 'all' || source !== 'all'
	);

	function emit() {
		onchange?.({ search: search.trim(), kind, source });
	}

	function reset() {
		if (disabled) return;
		search = '';
		kind = 'all';
		source = 'all';
		emit();
	}
</script>

<section
	aria-label={copy.filterLabel}
	class={cn(
		'flex flex-col gap-2.5 rounded-card border-[1.5px] border-card-border bg-white p-3',
		className
	)}
>
	<SearchField
		value={search}
		placeholder={copy.searchPlaceholder}
		ariaLabel={copy.searchLabel}
		oninput={(value) => {
			if (disabled) return;
			search = value;
			emit();
		}}
	/>

	<fieldset class="m-0 flex flex-col gap-1.5 border-0 p-0" aria-label={copy.filterKindLabel}>
		<legend class="sr-only">{copy.filterKindLabel}</legend>
		<div class="flex flex-wrap gap-2">
			<Chip
				variant="filter"
				selected={kind === 'all'}
				{disabled}
				onclick={() => {
					if (disabled) return;
					kind = 'all';
					emit();
				}}
			>
				{copy.allKinds}
			</Chip>
			{#each resolvedKindOptions as option (option.value)}
				<Chip
					variant="filter"
					selected={kind === option.value}
					{disabled}
					onclick={() => {
						if (disabled) return;
						kind = option.value;
						emit();
					}}
				>
					{option.label}
				</Chip>
			{/each}
		</div>
	</fieldset>

	<fieldset class="m-0 flex flex-col gap-1.5 border-0 p-0" aria-label={copy.filterSourceLabel}>
		<legend class="sr-only">{copy.filterSourceLabel}</legend>
		<div class="flex flex-wrap gap-2">
			{#each sourceOptions as option (option.value)}
				<Chip
					variant="filter"
					selected={source === option.value}
					{disabled}
					onclick={() => {
						if (disabled) return;
						source = option.value;
						emit();
					}}
				>
					{option.label}
				</Chip>
			{/each}
		</div>
	</fieldset>

	<div class="flex flex-wrap items-center justify-between gap-2">
		{#if resultCount !== undefined && totalCount !== undefined}
			<span class="type-caption text-ink-2" role="status" aria-live="polite">
				{copy.resultCount(resultCount, totalCount)}
			</span>
		{:else if loading}
			<span class="type-caption text-ink-2" role="status">{farmCopy.common.loading}</span>
		{:else}
			<span></span>
		{/if}
		{#if hasActiveFilter}
			<Button variant="tonal-green" size="m" {disabled} onclick={reset}>
				{copy.resetFilters}
			</Button>
		{/if}
	</div>
</section>
