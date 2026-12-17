<script lang="ts">
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import SegmentedTabs from '#lib/components/SegmentedTabs.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { cn } from '#lib/utils/cn';
	import { farmCopy } from '../constants';
	import type { SprayWindow, WeatherAlertData, WeatherPanelData } from '../types';
	import WeatherAlertBanner from './WeatherAlertBanner.svelte';

	interface Props {
		data?: WeatherPanelData | null;
		title?: string;
		loading?: boolean;
		error?: string;
		onRetry?: () => void;
		offline?: boolean;
		onOpenAlert?: (alert: WeatherAlertData) => void;
		class?: string;
	}

	let {
		data,
		title = farmCopy.weather.panelTitle,
		loading = false,
		error,
		onRetry,
		offline = false,
		onOpenAlert,
		class: className = ''
	}: Props = $props();

	const copy = farmCopy.weather;
	const tabs = [
		{ value: 'hourly', label: copy.hourlyTab },
		{ value: 'daily', label: copy.dailyTab }
	];
	let range = $state('hourly');
	let chartAttempt = $state(0);

	const chartItems = $derived.by(() => {
		if (!data) return [] as Array<{ label: string; value: number; tone: 'blue' }>;
		if (range === 'hourly') {
			return (data.hourly ?? [])
				.filter((point) => point.rainProbability !== undefined)
				.map((point) => ({
					label: point.timeLabel,
					value: point.rainProbability ?? 0,
					tone: 'blue' as const
				}));
		}
		return (data.daily ?? [])
			.filter((point) => point.rainProbability !== undefined)
			.map((point) => ({
				label: point.dateLabel,
				value: point.rainProbability ?? 0,
				tone: 'blue' as const
			}));
	});

	const sprayStyles: Record<
		SprayWindow['quality'],
		{ wrap: string; ink: string; icon: 'check' | 'alert-dot' | 'x' }
	> = {
		good: { wrap: 'border-mint-200 bg-mint-50', ink: 'text-green-700', icon: 'check' },
		fair: { wrap: 'border-orange-border bg-yellow-50', ink: 'text-yellow-ink', icon: 'alert-dot' },
		avoid: { wrap: 'border-red-border bg-red-50', ink: 'text-red-ink', icon: 'x' }
	};
</script>

<section class={cn('flex flex-col gap-3', className)}>
	{#if title}
		<header class="flex flex-col gap-0.5">
			<h2 class="type-section m-0 text-ink">{title}</h2>
			{#if data?.communeLabel}
				<span class="flex items-center gap-1 type-caption text-ink-2">
					<Icon name="vi-tri" size={14} strokeWidth={1.75} />
					{data.communeLabel}
				</span>
			{/if}
			{#if data?.updatedAtLabel}
				<span class="type-caption text-ink-2">{copy.updatedAt(data.updatedAtLabel)}</span>
			{/if}
		</header>
	{/if}

	{#if loading}
		<div
			role="status"
			class="flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4"
		>
			<Skeleton class="h-20 w-full rounded-block" />
			<Skeleton class="h-4 w-2/3" />
			<Skeleton class="h-4 w-1/2" />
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
	{:else if !data}
		<EmptyState title={copy.emptyTitle} description={copy.emptyDescription} />
	{:else}
		{#if offline}
			<InlineBanner tone="warn" description={copy.staleOffline} />
		{/if}

		{#if data.current}
			<section
				aria-label={copy.currentLabel}
				class="flex flex-col gap-3 rounded-card border-[1.5px] border-mint-200 bg-mint-50 p-4"
			>
				<div class="flex items-start gap-3">
					<span
						class="flex size-12 shrink-0 items-center justify-center rounded-icon-tile border border-mint-200 bg-white text-green-700"
					>
						<Icon name={data.current.icon ?? 'thoi-tiet'} size={26} strokeWidth={1.75} />
					</span>
					<div class="flex min-w-0 flex-1 flex-col gap-0.5">
						<span class="type-caption text-ink-2">{copy.currentLabel}</span>
						{#if data.current.temperature}
							<span class="type-hero text-ink">{data.current.temperature}</span>
						{/if}
						{#if data.current.condition}
							<span class="type-body text-ink-2">{data.current.condition}</span>
						{/if}
					</div>
				</div>
				<ul class="m-0 flex list-none flex-wrap gap-2 p-0">
					{#if data.current.humidity}
						<li class="rounded-pill border border-mint-200 bg-white px-3 py-1 text-13 text-ink">
							{copy.humidity(data.current.humidity)}
						</li>
					{/if}
					{#if data.current.rainProbability !== undefined}
						<li class="rounded-pill border border-blue-200 bg-white px-3 py-1 text-13 text-blue-600">
							{copy.rain(data.current.rainProbability)}
						</li>
					{/if}
					{#if data.current.wind}
						<li class="rounded-pill border border-mint-200 bg-white px-3 py-1 text-13 text-ink">
							{copy.wind(data.current.wind)}
						</li>
					{/if}
					{#if data.current.uv}
						<li class="rounded-pill border border-mint-200 bg-white px-3 py-1 text-13 text-ink">
							{copy.uv(data.current.uv)}
						</li>
					{/if}
				</ul>
			</section>
		{/if}

		{#if data.alerts && data.alerts.length > 0}
			<div class="flex flex-col gap-2">
				<h3 class="m-0 type-card-title text-ink">{copy.alertsTitle}</h3>
				{#each data.alerts as alert, index (alert.id ?? index)}
					<WeatherAlertBanner {alert} onOpen={onOpenAlert} />
				{/each}
			</div>
		{/if}

		<SegmentedTabs items={tabs} bind:value={range} ariaLabel={copy.tabsLabel} />

		{#if range === 'hourly'}
			<section class="flex flex-col gap-2" aria-label={copy.hourlyTitle}>
				<h3 class="m-0 type-card-title text-ink">{copy.hourlyTitle}</h3>
				{#if data.hourly && data.hourly.length > 0}
					<ul class="m-0 flex list-none gap-2 overflow-x-auto p-0 pb-1">
						{#each data.hourly as point (point.timeLabel)}
							<li
								class="flex min-w-[84px] shrink-0 flex-col items-center gap-1 rounded-block border border-card-border bg-white p-2.5 text-center"
							>
								<span class="type-caption font-medium text-ink-2">{point.timeLabel}</span>
								<span
									class="flex size-9 items-center justify-center rounded-pill bg-mint-50 text-green-700"
								>
									<Icon name={point.icon ?? 'thoi-tiet'} size={20} strokeWidth={1.75} />
								</span>
								{#if point.temperature}
									<span class="text-15 font-semibold text-ink">{point.temperature}</span>
								{/if}
								{#if point.condition}
									<span class="type-caption text-ink-2">{point.condition}</span>
								{/if}
								{#if point.rainProbability !== undefined}
									<span class="type-caption text-blue-600">{copy.rain(point.rainProbability)}</span>
								{/if}
							</li>
						{/each}
					</ul>
				{:else}
					<p class="m-0 rounded-block border border-card-border-soft bg-surface-tint p-3 type-body text-ink-2">
						{copy.hourlyEmpty}
					</p>
				{/if}
			</section>
		{:else}
			<section class="flex flex-col gap-2" aria-label={copy.dailyTitle}>
				<h3 class="m-0 type-card-title text-ink">{copy.dailyTitle}</h3>
				{#if data.daily && data.daily.length > 0}
					<ul class="m-0 flex list-none flex-col gap-2 p-0">
						{#each data.daily as point (point.dateLabel)}
							{@const temp = copy.temperatureRange(point.minTemp, point.maxTemp)}
							<li
								class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-block border border-card-border bg-white p-2.5"
							>
								<span class="flex min-w-0 items-center gap-2">
									<span
										class="flex size-9 shrink-0 items-center justify-center rounded-pill bg-mint-50 text-green-700"
									>
										<Icon name={point.icon ?? 'thoi-tiet'} size={20} strokeWidth={1.75} />
									</span>
									<span class="flex min-w-0 flex-col">
										<span class="text-15 font-medium text-ink">
											{point.weekdayLabel ?? point.dateLabel}
										</span>
										<span class="type-caption text-ink-2">
											{[point.weekdayLabel ? point.dateLabel : undefined, point.condition]
												.filter(Boolean)
												.join(' · ')}
										</span>
									</span>
								</span>
								<span class="flex flex-col items-end gap-0.5">
									{#if temp}
										<span class="text-15 font-semibold text-ink">{temp}</span>
									{/if}
									{#if point.rainProbability !== undefined || point.rainAmountLabel}
										<span class="type-caption text-blue-600">
											{[point.rainProbability !== undefined
												? copy.rain(point.rainProbability)
												: undefined, point.rainAmountLabel]
												.filter(Boolean)
												.join(' · ')}
										</span>
									{/if}
								</span>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="m-0 rounded-block border border-card-border-soft bg-surface-tint p-3 type-body text-ink-2">
						{copy.dailyEmpty}
					</p>
				{/if}
			</section>
		{/if}

		{#if chartItems.length > 0}
			{#key chartAttempt}
				{#await import('#lib/components/BarChart.svelte')}
					<p class="m-0 type-caption text-ink-2" role="status">{farmCopy.common.loading}</p>
				{:then module}
					{@const BarChart = module.default}
					<BarChart
						title={copy.rainChartTitle}
						unit={copy.rainChartUnit}
						items={chartItems}
						source={data.sourceLabel ?? copy.rainChartSource}
					/>
				{:catch}
					<InlineBanner
						tone="warn"
						description={copy.rainChartLoadError}
						actionLabel={farmCopy.common.retry}
						onAction={() => (chartAttempt += 1)}
					/>
				{/await}
			{/key}
		{/if}

		<section class="flex flex-col gap-2" aria-label={copy.sprayTitle}>
			<h3 class="m-0 type-card-title text-ink">{copy.sprayTitle}</h3>
			{#if data.sprayWindows && data.sprayWindows.length > 0}
				<ul class="m-0 flex list-none flex-col gap-2 p-0">
					{#each data.sprayWindows as window, index (window.id ?? index)}
						{@const style = sprayStyles[window.quality]}
						<li
							class={cn(
								'flex items-start gap-3 rounded-block border-[1.5px] p-3',
								style.wrap
							)}
						>
							<span
								class={cn(
									'flex size-9 shrink-0 items-center justify-center rounded-pill bg-white',
									style.ink
								)}
							>
								<Icon name={style.icon} size={18} strokeWidth={2.1} />
							</span>
							<span class="flex min-w-0 flex-1 flex-col gap-0.5">
								<span class="flex flex-wrap items-center gap-x-2 gap-y-0.5">
									<span class="text-15 font-semibold text-ink">{window.timeLabel}</span>
									<span class={cn('text-13 font-medium', style.ink)}>
										{window.label ?? copy.sprayQuality[window.quality]}
									</span>
								</span>
								{#if window.detail}
									<span class="type-caption text-ink-2">{window.detail}</span>
								{/if}
								{#if window.rainProbability !== undefined}
									<span class="type-caption text-blue-600">{copy.rain(window.rainProbability)}</span>
								{/if}
							</span>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="m-0 rounded-block border border-card-border-soft bg-surface-tint p-3 type-body text-ink-2">
					{copy.sprayEmpty}
				</p>
			{/if}
		</section>

		{#if data.sourceLabel}
			<p class="m-0 type-caption text-ink-2">{copy.sourcePrefix}: {data.sourceLabel}</p>
		{/if}
	{/if}
</section>
