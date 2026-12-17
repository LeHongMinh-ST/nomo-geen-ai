<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import Chip from '#lib/components/Chip.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import HealthScoreGauge from '#lib/components/HealthScoreGauge.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { cn } from '#lib/utils/cn';
	import { farmCopy } from '../constants';
	import type { FarmDomain, FarmSummaryData } from '../types';

	interface Props {
		farm?: FarmSummaryData | null;
		loading?: boolean;
		error?: string;
		unregistered?: boolean;
		selectedDomain?: FarmDomain | 'all';
		onRetry?: () => void;
		onStartOnboarding?: () => void;
		onOpen?: () => void;
		onDomainSelect?: (domain: FarmDomain | 'all') => void;
		disabled?: boolean;
		class?: string;
	}

	let {
		farm,
		loading = false,
		error,
		unregistered = false,
		selectedDomain = 'all',
		onRetry,
		onStartOnboarding,
		onOpen,
		onDomainSelect,
		disabled = false,
		class: className = ''
	}: Props = $props();

	const copy = farmCopy.farmSummary;
	const domains = $derived(farm?.domains ?? []);
</script>

{#if loading}
	<div
		role="status"
		class={cn(
			'flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4',
			className
		)}
	>
		<Skeleton class="h-5 w-2/3" />
		<Skeleton class="h-4 w-1/2" />
		<Skeleton class="h-24 w-full rounded-block" />
		<p class="m-0 type-caption text-ink-2">{copy.loading}</p>
	</div>
{:else if error}
	<InlineBanner
		tone="danger"
		title={copy.errorTitle}
		description={error || copy.errorDetail}
		actionLabel={onRetry ? farmCopy.common.retry : undefined}
		onAction={onRetry}
		class={className}
	/>
{:else if unregistered}
	<section
		class={cn(
			'flex flex-col gap-3 rounded-card border-[1.5px] border-mint-200 bg-mint-50 p-4 text-ink',
			className
		)}
	>
		<h2 class="type-card-title m-0 text-ink">{copy.unregisteredTitle}</h2>
		<p class="m-0 type-body text-ink-2">{copy.unregisteredDescription}</p>
		{#if onStartOnboarding}
			<Button variant="primary" size="l" full disabled={disabled} onclick={onStartOnboarding}>
				{copy.unregisteredCta}
			</Button>
		{/if}
	</section>
{:else if !farm}
	<EmptyState
		title={copy.emptyTitle}
		description={copy.emptyDescription}
		actionLabel={onStartOnboarding ? copy.unregisteredCta : undefined}
		onAction={onStartOnboarding}
		class={className}
	/>
{:else}
	<section
		class={cn(
			'flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4 text-ink',
			className
		)}
	>
		<header class="flex items-start gap-3">
			<span
				class="flex size-12 shrink-0 items-center justify-center rounded-icon-tile border border-divider bg-mint-50 text-green-700"
			>
				<Icon name="nha-vuon" size={24} strokeWidth={1.75} />
			</span>
			<div class="flex min-w-0 flex-1 flex-col gap-0.5">
				<h2 class="type-card-title m-0 text-ink">{farm.name}</h2>
				{#if farm.description}
					<p class="m-0 type-caption text-ink-2">{farm.description}</p>
				{/if}
				{#if farm.locationLabel}
					<span class="flex items-center gap-1 type-caption text-ink-2">
						<Icon name="vi-tri" size={14} strokeWidth={1.75} />
						{farm.locationLabel}
					</span>
				{/if}
			</div>
		</header>

		{#if domains.length > 1}
			<fieldset
				class="m-0 flex flex-wrap gap-2 border-0 p-0"
				aria-label={copy.openDomainsLabel}
			>
				<Chip
					variant="filter"
					selected={selectedDomain === 'all'}
					disabled={disabled || !onDomainSelect}
					onclick={() => onDomainSelect?.('all')}
				>
					{farmCopy.common.domains.all}
				</Chip>
				{#each domains as domain (domain)}
					<Chip
						variant="filter"
						selected={selectedDomain === domain}
						disabled={disabled || !onDomainSelect}
						onclick={() => onDomainSelect?.(domain)}
					>
						{farmCopy.common.domains[domain]}
					</Chip>
				{/each}
			</fieldset>
		{/if}

		<div class="flex flex-col gap-3 rounded-block border border-line-soft bg-surface-tint p-3">
			{#if farm.healthScore !== undefined && farm.healthScore !== null}
				<div class="flex flex-col items-center gap-1">
					<HealthScoreGauge
						score={farm.healthScore}
						label={copy.healthLabel}
						source={farm.healthSource}
						size="sm"
					/>
					{#if farm.healthLabel}
						<Badge tone="neutral" showIcon={false}>{farm.healthLabel}</Badge>
					{/if}
				</div>
			{:else}
				<p class="m-0 type-caption text-ink-2">{copy.noHealth}</p>
			{/if}

			<div class="flex flex-wrap items-center gap-2 border-t border-line-soft pt-2.5">
				<span class="type-caption font-medium text-ink-2">{copy.weatherTitle}</span>
				{#if farm.weather}
					<span class="flex items-center gap-1 text-15 text-ink">
						<Icon name={farm.weather.icon ?? 'thoi-tiet'} size={18} strokeWidth={1.75} class="text-green-700" />
						{farm.weather.summary ?? farm.weather.temperature ?? ''}
					</span>
					{#if farm.weather.temperature && farm.weather.summary}
						<span class="type-caption text-ink-2">{farm.weather.temperature}</span>
					{/if}
					{#if farm.weather.humidity}
						<span class="type-caption text-ink-2">{farmCopy.farmSummary.humidity(farm.weather.humidity)}</span>
					{/if}
					{#if farm.weather.rainProbability !== undefined}
						<span class="type-caption text-blue-600">
							{copy.rain(farm.weather.rainProbability)}
						</span>
					{/if}
				{:else}
					<span class="type-caption text-ink-2">{copy.noWeather}</span>
				{/if}
			</div>
		</div>

		{#if farm.counts && farm.counts.length > 0}
			<ul class="m-0 flex list-none flex-wrap gap-2 p-0">
				{#each farm.counts as item (item.label)}
					<li
						class="inline-flex min-h-8 items-center gap-1.5 rounded-pill border border-line-soft bg-mint-50 px-3 py-1 text-14 text-ink"
					>
						{#if item.icon}
							<Icon name={item.icon} size={16} strokeWidth={1.75} class="text-green-700" />
						{/if}
						<span class="font-semibold">{item.value}</span>
						<span class="text-ink-2">{item.label}</span>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="m-0 type-caption text-ink-2">{copy.noCounts}</p>
		{/if}

		{#if onOpen}
			<Button variant="tonal-green" size="m" full disabled={disabled} onclick={onOpen}>
				{farmCopy.common.view}
			</Button>
		{/if}
	</section>
{/if}
