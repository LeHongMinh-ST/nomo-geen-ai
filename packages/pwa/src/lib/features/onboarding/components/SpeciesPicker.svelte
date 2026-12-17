<script lang="ts">
	import {
		Button,
		Chip,
		EmptyState,
		Icon,
		InlineBanner,
		SearchField,
		Skeleton,
		TextField
	} from '#lib/components';
	import { cn } from '#lib/utils/cn';
	import { onboardingFlowCopy } from '../constants';
	import type { ProductionDomain, SpeciesOption } from '../types';

	interface Props {
		options: SpeciesOption[];
		values?: string[];
		domainFilter?: ProductionDomain;
		loading?: boolean;
		error?: string;
		disabled?: boolean;
		allowCustom?: boolean;
		customValue?: string;
		class?: string;
		onchange?: (values: string[], selected: SpeciesOption[]) => void;
		onAddCustom?: (name: string) => void;
		onCapture?: () => void;
		onSkip?: () => void;
		onRetry?: () => void;
	}

	let {
		options,
		values = $bindable<string[]>([]),
		domainFilter,
		loading = false,
		error,
		disabled = false,
		allowCustom = true,
		customValue = $bindable(''),
		class: className = '',
		onchange,
		onAddCustom,
		onCapture,
		onSkip,
		onRetry
	}: Props = $props();

	const copy = onboardingFlowCopy.species;
	let query = $state('');
	let customError = $state('');

	const scoped = $derived(
		domainFilter ? options.filter((option) => option.domain === domainFilter) : options
	);
	const filtered = $derived.by(() => {
		const needle = query.trim().toLowerCase();
		if (!needle) return scoped;
		return scoped.filter((option) =>
			`${option.label} ${option.description ?? ''}`.toLowerCase().includes(needle)
		);
	});
	const selected = $derived(
		values
			.map((value) => options.find((option) => option.value === value))
			.filter((option): option is SpeciesOption => Boolean(option))
	);

	function toggle(option: SpeciesOption) {
		if (disabled) return;
		const next = values.includes(option.value)
			? values.filter((item) => item !== option.value)
			: [...values, option.value];
		values = next;
		onchange?.(
			next,
			next
				.map((value) => options.find((item) => item.value === value))
				.filter((item): item is SpeciesOption => Boolean(item))
		);
	}

	function addCustom() {
		if (disabled || loading) return;
		const name = customValue.trim();
		if (!name) {
			customError = copy.customRequired;
			return;
		}
		customError = '';
		customValue = '';
		onAddCustom?.(name);
	}
</script>

<div class={cn('flex flex-col gap-3', className)}>
	<div class="flex flex-col gap-1">
		<h2 class="type-section m-0 text-ink">{copy.title}</h2>
		<p class="m-0 type-caption text-ink-2">{copy.subtitle}</p>
	</div>

	{#if error}
		<InlineBanner
			tone="danger"
			description={error}
			actionLabel={onRetry ? copy.retryLabel : undefined}
			onAction={onRetry}
		/>
	{/if}

	<SearchField
		value={query}
		placeholder={copy.searchPlaceholder}
		ariaLabel={copy.searchLabel}
		oninput={(value) => (query = value)}
	/>

	{#if loading}
		<div class="flex flex-col gap-2" role="status">
			<p class="m-0 type-caption text-ink-2">{copy.loading}</p>
			<div class="flex gap-2">
				<Skeleton class="h-11 w-24" />
				<Skeleton class="h-11 w-28" />
				<Skeleton class="h-11 w-20" />
			</div>
		</div>
	{:else if filtered.length === 0}
		<EmptyState title={copy.empty} />
	{:else}
		<fieldset class="m-0 flex flex-wrap gap-2 border-0 p-0" aria-label={copy.title}>
			{#each filtered as option (option.value)}
				<Chip
					variant="filter"
					selected={values.includes(option.value)}
					disabled={disabled}
					onclick={() => toggle(option)}
				>
					{option.label}
				</Chip>
			{/each}
		</fieldset>
	{/if}

	{#if selected.length > 0}
		<p class="m-0 type-caption text-ink-2" role="status">{copy.selectedLabel(selected.length)}</p>
	{/if}

	{#if allowCustom && onAddCustom}
		<div class="flex items-end gap-2">
			<TextField
				bind:value={customValue}
				label={copy.customLabel}
				placeholder={copy.customPlaceholder}
				error={customError}
				disabled={disabled || loading}
				class="min-w-0 flex-1"
				oninput={() => (customError = '')}
			/>
			<Button
				variant="tonal-green"
				size="m"
				disabled={disabled || loading}
				onclick={addCustom}
			>
				{copy.addCustom}
			</Button>
		</div>
	{/if}

	<div class="flex flex-wrap gap-2">
		{#if onCapture}
			<Button variant="tonal-blue" size="m" disabled={disabled} onclick={onCapture}>
				<Icon name="camera" size={18} strokeWidth={1.75} />
				{copy.captureLabel}
			</Button>
		{/if}
		{#if onSkip}
			<Button variant="tonal-green" size="m" disabled={disabled} onclick={onSkip}>
				{copy.skip}
			</Button>
		{/if}
	</div>
</div>
