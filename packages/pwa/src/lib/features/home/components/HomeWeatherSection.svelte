<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { InlineBanner, Skeleton } from '#lib/components';
	import { apiErrorMessage } from '#lib/kernel/api';
	import { goto } from '$app/navigation';
	import { homeCopy } from '../constants';
	import { weatherViewModel, weatherWarning } from '../model';
	import { weatherQueryOptions } from '../queries';

	interface Props {
		householdId: string | null;
	}

	let { householdId }: Props = $props();
	const weatherQuery = createQuery(() => weatherQueryOptions(householdId));
	const view = $derived(weatherQuery.data ? weatherViewModel(weatherQuery.data) : null);
	const warning = $derived(weatherWarning(view));
	const alertMessage = $derived.by(() => {
		if (!view) return '';
		if (view.alerts.length > 0) {
			const unique = new Map(
				view.alerts.map((alert) => [`${alert.title}: ${alert.message}`, alert]),
			);
			return [...unique.values()].map((alert) => `${alert.title}: ${alert.message}`).join(' · ');
		}
		if (warning) {
			return `${warning.title}: ${warning.description}${warning.recommendation ? ` ${warning.recommendation}` : ''}`;
		}
		return '';
	});
	const errorText = $derived(
		weatherQuery.isError ? apiErrorMessage(weatherQuery.error) : '',
	);
</script>

<section
	class="flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4"
	aria-label={homeCopy.weatherTitle}
>
	<header class="flex items-center justify-between gap-2">
		<h2 class="type-section m-0 text-ink">{homeCopy.weatherTitle}</h2>
		<button
			type="button"
			class="ng-btn inline-flex min-h-11 items-center px-1 text-15 font-medium text-ink-2"
			onclick={() => void goto('/weather')}
		>
			Xem 7 ngày ›
		</button>
	</header>

	{#if weatherQuery.isPending}
		<div class="flex flex-col gap-2" role="status">
			<Skeleton class="h-8 w-1/2" />
			<Skeleton class="h-16 w-full rounded-block" />
			<p class="m-0 type-caption text-ink-2">{homeCopy.weatherLoading}</p>
		</div>
	{:else if errorText && !view}
		<InlineBanner
			tone="danger"
			title={homeCopy.weatherErrorTitle}
			description={errorText}
			actionLabel={homeCopy.retryLabel}
			onAction={() => void weatherQuery.refetch()}
		/>
	{:else if view}
		{#if errorText}
			<InlineBanner
				tone="warn"
				title={homeCopy.weatherErrorTitle}
				description={`${errorText} ${homeCopy.weatherSummaryFallback}`}
				actionLabel={homeCopy.retryLabel}
				onAction={() => void weatherQuery.refetch()}
			/>
		{/if}
		{#if view.available}
			<div class="flex items-start justify-between gap-3">
				<div class="flex min-w-0 flex-col gap-1">
					<span class="text-32 font-semibold leading-none text-ink">{view.temp}</span>
					<span class="type-caption text-ink-2">{view.locationLabel}</span>
					<span class="type-caption text-ink-2">{view.summary}</span>
				</div>
				<div class="flex shrink-0 flex-col gap-1 text-right">
					{#each view.metrics as metric (metric.label)}
						<span class="type-caption text-ink-2">
							{metric.label} <b class="text-ink">{metric.value}</b>
						</span>
					{/each}
				</div>
			</div>

			{#if alertMessage}
				<InlineBanner tone="warn" title="Cảnh báo thời tiết" description={alertMessage} />
			{:else}
				<p class="m-0 type-caption text-ink-2">{homeCopy.weatherNoAlert}</p>
			{/if}

			{#if view.daily.length > 0}
				<div class="flex flex-col gap-1">
					<h3 class="type-card-title m-0 text-ink">Dự báo</h3>
					<ul class="m-0 flex list-none flex-col gap-1 p-0">
						{#each view.daily.slice(0, 4) as day (day.date || day.day)}
							<li class="flex items-center justify-between gap-2 type-caption text-ink-2">
								<span class="font-medium text-ink">{day.day} {day.date}</span>
								<span>{day.condition} · {day.high}/{day.low}</span>
								<span>{day.rainProbability}</span>
							</li>
						{/each}
					</ul>
				</div>
			{/if}

			{#if view.impacts.length > 0}
				<div class="flex flex-col gap-2 border-t border-line-soft pt-3">
					<h3 class="type-card-title m-0 text-ink">{homeCopy.weatherImpactsTitle}</h3>
					{#each view.impacts as impact (`${impact.code}:${impact.unitId ?? 'all'}`)}
						<article class="flex flex-col gap-1 rounded-block border border-line-soft bg-surface-tint p-3">
							<div class="flex items-center justify-between gap-2">
								<span class="text-15 font-semibold text-ink">{impact.unitLabel}</span>
								<span class="type-caption font-medium text-orange-ink">{impact.severityLabel}</span>
							</div>
							<p class="m-0 type-caption text-ink-2">{impact.description}</p>
							<p class="m-0 type-caption text-ink-2">
								{homeCopy.weatherImpactRecommendationLabel}: {impact.recommendation}
							</p>
						</article>
					{/each}
					{#if view.missingDataNote}
						<p class="m-0 type-caption text-ink-2">{view.missingDataNote}</p>
					{/if}
				</div>
			{/if}
		{:else}
			<InlineBanner
				tone="warn"
				title={homeCopy.weatherErrorTitle}
				description={view.summary || homeCopy.weatherUnavailable}
				actionLabel={homeCopy.retryLabel}
				onAction={() => void weatherQuery.refetch()}
			/>
		{/if}
	{:else}
		<InlineBanner
			tone="warn"
			title={homeCopy.weatherErrorTitle}
			description={homeCopy.weatherUnavailable}
			actionLabel={homeCopy.retryLabel}
			onAction={() => void weatherQuery.refetch()}
		/>
	{/if}
</section>
