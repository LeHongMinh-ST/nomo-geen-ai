<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { ErrorState, Icon, InlineBanner, Skeleton } from '#lib/components';
	import { apiErrorMessage } from '#lib/kernel/api';
	import { offlineCacheKey, offlineCacheStatus } from '#lib/query/offline-cache.svelte';
	import OfflineDataBanner from '#lib/query/offline-data-banner.svelte';
	import { cn } from '#lib/utils/cn';
	import { resolve } from '$app/paths';
	import { homeCopy, homeRoutes } from '../constants';
	import { weatherViewModel } from '../model';
	import { weatherQueryOptions } from '../queries';

	let { householdId }: { householdId: string | null } = $props();

	const weatherQuery = createQuery(() => weatherQueryOptions(householdId));
	const weatherView = $derived(weatherQuery.data ? weatherViewModel(weatherQuery.data) : null);
	const weatherCacheKey = $derived(offlineCacheKey(householdId, 'weather'));
	const weatherCache = $derived(offlineCacheStatus(weatherCacheKey));

	function voiceHref(question: string = homeCopy.voicePrompt): string {
		const base = resolve(homeRoutes.voice);
		return question ? `${base}?q=${encodeURIComponent(question)}` : base;
	}
</script>

<section
	aria-label={homeCopy.weatherTitle}
	class="mt-[18px] rounded-[28px] bg-[linear-gradient(180deg,#C9EEFA_0%,#DDF4EC_55%,#E4F5E8_100%)] px-5 pb-4"
>
	<div>
		<div class="relative h-[76px]">
			<h2 class="absolute top-[22px] left-[12px] m-0 text-22 leading-[30px] font-semibold text-ink">
				{homeCopy.weatherTitle}
			</h2>
			<svg
				width="96"
				height="76"
				viewBox="0 0 104 84"
				class="absolute right-[12px] bottom-0"
				aria-hidden="true"
				focusable="false"
			>
				<path
					d="M58 84 C58 60 54 44 44 30"
					fill="none"
					stroke="#3F8F3A"
					stroke-linecap="round"
					stroke-width="3"
				/>
				<path
					d="M62 84 C64 62 72 48 86 40"
					fill="none"
					stroke="#3F8F3A"
					stroke-linecap="round"
					stroke-width="3"
				/>
				<path d="M44 30 C30 30 22 22 22 10 C34 10 42 18 44 30Z" fill="#8CC441" />
				<path d="M50 52 C38 56 28 52 22 42 C34 38 44 42 50 52Z" fill="#5FAF4E" />
				<path d="M86 40 C88 28 96 22 104 22 C102 34 96 40 86 40Z" fill="#8CC441" />
				<path d="M68 60 C74 50 84 46 96 48 C90 58 80 62 68 60Z" fill="#5FAF4E" />
			</svg>
		</div>

		{#if weatherCache?.fromCache}
			<OfflineDataBanner
				label={homeCopy.offlineCacheLabels.weather}
				updatedAt={weatherCache.updatedAt}
				class="mb-2"
			/>
		{/if}

		{#if weatherQuery.isPending}
			<div
				role="status"
				aria-label={homeCopy.weatherLoading}
				class="rounded-[24px] bg-white px-4 pt-3.5 pb-4"
			>
				<p class="m-0 text-14 text-ink-2">{homeCopy.weatherLoading}</p>
				<Skeleton class="mt-3 h-14 w-32" />
				<Skeleton class="mt-3 h-4 w-3/4" />
				<div class="mt-4 grid grid-cols-3 gap-2">
					<Skeleton class="h-12 w-full" />
					<Skeleton class="h-12 w-full" />
					<Skeleton class="h-12 w-full" />
				</div>
			</div>
		{:else if weatherQuery.isError}
			<ErrorState
				title={homeCopy.weatherErrorTitle}
				description={apiErrorMessage(weatherQuery.error)}
				actionLabel={homeCopy.retryLabel}
				onAction={() => void weatherQuery.refetch()}
			/>
		{:else if weatherView?.available}
			<div class="rounded-[24px] bg-white px-4 pt-3.5 pb-3.5 text-ink">
				<div class="flex items-center justify-between gap-3">
					<span class="text-17 leading-6 font-medium">{weatherView.locationLabel}</span>
					<a
						href={resolve(homeRoutes.weather)}
						class="inline-flex min-h-10 items-center gap-0.5 text-14 text-ink-2 no-underline"
					>
						{homeCopy.weatherViewAll}
						<Icon name="chevrons-right" size={18} strokeWidth={1.75} />
					</a>
				</div>
				<div
					class="flex h-24 items-center gap-3.5 overflow-hidden rounded-block bg-[linear-gradient(135deg,#EAF6FD_0%,#D8EEFA_100%)] px-3.5 py-3"
				>
					<svg width="56" height="56" viewBox="0 0 40 40" class="shrink-0" aria-hidden="true" focusable="false">
						<circle cx="20" cy="20" r="9" fill="#F5A623" />
						<g stroke="#F5A623" stroke-linecap="round" stroke-width="2.6">
							<path
								d="M20 3v4 M20 33v4 M3 20h4 M33 20h4 M8 8l2.8 2.8 M29.2 29.2L32 32 M8 32l2.8-2.8 M29.2 10.8L32 8"
							/>
						</g>
					</svg>
					<span class="flex min-w-0 flex-col">
						<span class="text-[34px] leading-[38px] font-medium">{weatherView.temp}</span>
						<span class="truncate text-14 leading-5 text-ink-blue">{weatherView.summary}</span>
					</span>
				</div>
				{#if weatherView.hasForecast}
					<div class="mt-1.5 grid grid-cols-3">
						{#each weatherView.forecast as item, index (item.day)}
							<span
								class={cn(
									'flex flex-col items-center gap-0.5 px-0.5 pt-2.5 pb-3',
									index < weatherView.forecast.length - 1 && 'border-r border-line-soft',
								)}
							>
								<span class="text-14 text-ink-2">{item.day}</span>
								{#if item.kind === 'sun'}
									<svg width="30" height="30" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
										<circle cx="20" cy="20" r="9" fill="#F5A623" />
										<g stroke="#F5A623" stroke-linecap="round" stroke-width="2.6">
											<path
												d="M20 3v4 M20 33v4 M3 20h4 M33 20h4 M8 8l2.8 2.8 M29.2 29.2L32 32 M8 32l2.8-2.8 M29.2 10.8L32 8"
											/>
										</g>
									</svg>
								{:else if item.kind === 'rain'}
									<svg width="30" height="30" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
										<path d="M12 26a7 7 0 0 1 1-13.9A9 9 0 0 1 30 15a5.5 5.5 0 0 1 0 11z" fill="#9CC9E8" />
										<path
											d="M15 30l-2 4 M21 30l-2 4 M27 30l-2 4"
											stroke="#0A6FC2"
											stroke-linecap="round"
											stroke-width="2.4"
										/>
									</svg>
								{:else}
									<svg width="30" height="30" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
										<circle cx="15" cy="15" r="6" fill="#F5A623" />
										<path d="M13 30a6.5 6.5 0 0 1 1-12.9A8 8 0 0 1 29 20a5 5 0 0 1 0 10z" fill="#CFE3F1" />
									</svg>
								{/if}
								<b class="text-17 font-semibold text-ink">{item.temp}</b>
								<span class="text-13 text-ink-2">{item.note}</span>
							</span>
						{/each}
					</div>
				{:else if weatherView.metrics.length > 0}
					<div class="mt-1.5 grid grid-cols-3">
						{#each weatherView.metrics as item, index (item.label)}
							<span
								class={cn(
									'flex flex-col items-center gap-0.5 px-0.5 pt-2.5 pb-3',
									index < weatherView.metrics.length - 1 && 'border-r border-line-soft',
								)}
							>
								<b class="text-17 font-semibold text-ink">{item.value}</b>
								<span class="text-13 text-ink-2">{item.label}</span>
							</span>
						{/each}
					</div>
				{/if}
			</div>
		{:else}
			<div class="rounded-[24px] bg-white px-4 pt-3.5 pb-4 text-ink">
				<div class="flex items-center justify-between gap-3">
					<span class="text-17 leading-6 font-medium">
						{weatherView?.locationLabel ?? homeCopy.locationFallback}
					</span>
					<a
						href={resolve(homeRoutes.weather)}
						class="inline-flex min-h-10 items-center gap-0.5 text-14 text-ink-2 no-underline"
					>
						{homeCopy.weatherViewAll}
						<Icon name="chevrons-right" size={18} strokeWidth={1.75} />
					</a>
				</div>
				<InlineBanner
					tone="info"
					description={weatherView?.summary ?? homeCopy.weatherUnavailable}
					class="mt-2"
				/>
			</div>
		{/if}

		{#if weatherView?.primaryAlert}
			{#if weatherView.alerts.length > 1}
				<ul class="mt-3 mb-0 flex list-none flex-col gap-2 p-0">
					{#each weatherView.alerts.slice(1) as alert (alert.alertId)}
						<li
							class="flex items-start gap-2 rounded-[16px] bg-yellow-50 px-3 py-2 text-14 leading-[20px] text-ink"
						>
							<Icon name="alert-dot" size={16} strokeWidth={2.2} class="mt-0.5 shrink-0 text-yellow-ink" />
							<span>
								<strong class="font-semibold text-yellow-ink">{alert.title}.</strong>
								{' '}{alert.message}
							</span>
						</li>
					{/each}
				</ul>
			{/if}
			<div class="mt-3 flex items-center gap-3 rounded-[20px] bg-yellow-50 py-3 pr-3 pl-4">
				<span class="flex-1 text-15 leading-[21px] text-ink">
					<strong class="font-semibold text-yellow-ink">{weatherView.primaryAlert.title}.</strong>
					{' '}{weatherView.primaryAlert.message}
				</span>
				<a
					href={voiceHref(weatherView.primaryAlert.title)}
					class="flex h-[60px] shrink-0 items-center gap-1.5 rounded-block bg-white pr-3 pl-2 text-15 font-medium text-blue-600 no-underline"
				>
					<span
						class="flex size-9 shrink-0 items-center justify-center rounded-pill bg-yellow-500 text-white"
					>
						<Icon name="alert-dot" size={18} strokeWidth={2.2} />
					</span>
					<span class="w-[60px] text-center leading-[17px] whitespace-pre-line">
						{homeCopy.weatherAlertAction.replace(' ', '\n')}
					</span>
				</a>
			</div>
		{:else if weatherView}
			<div
				class="mt-3 flex items-center gap-3 rounded-[20px] bg-mint-50 px-4 py-3 text-15 leading-[21px] text-ink"
			>
				<Icon name="check" size={18} strokeWidth={2} class="shrink-0 text-green-700" />
				<span>{homeCopy.weatherNoAlert}</span>
			</div>
		{/if}

		{#if weatherView && weatherView.impacts.length > 0}
			<div class="mt-3 rounded-[20px] bg-white px-4 py-3">
				<h3 class="m-0 text-15 leading-[21px] font-semibold text-ink">
					{homeCopy.weatherImpactsTitle}
				</h3>
				{#if weatherView.missingDataNote}
					<p class="mt-1 mb-0 text-13 leading-[18px] text-ink-2">
						{weatherView.missingDataNote}
					</p>
				{/if}
				<ul class="mt-2 mb-0 flex list-none flex-col gap-2.5 p-0">
					{#each weatherView.genericImpacts as impact (impact.code)}
						<li class="rounded-[16px] bg-[#F4F8F2] px-3 py-2.5">
							<div class="flex items-center justify-between gap-2">
								<span class="text-13 font-medium text-ink-2">{impact.unitLabel}</span>
								<span
									class="rounded-pill bg-yellow-50 px-2 py-0.5 text-13 leading-[18px] font-medium text-yellow-ink"
								>
									{impact.severityLabel}
								</span>
							</div>
							<p class="mt-1 mb-0 text-14 leading-[20px] text-ink">{impact.description}</p>
							<p class="mt-1 mb-0 text-13 leading-[18px] text-ink-2">
								{homeCopy.weatherImpactRecommendationLabel}: {impact.recommendation}
							</p>
						</li>
					{/each}
					{#each weatherView.unitImpactGroups as group (group.unitId)}
						<li class="rounded-[16px] bg-mint-50 px-3 py-2.5">
							<span class="text-14 leading-[20px] font-semibold text-ink">{group.unitLabel}</span>
							<ul class="mt-1.5 mb-0 flex list-none flex-col gap-2 p-0">
								{#each group.impacts as impact (impact.code)}
									<li>
										<span class="text-13 leading-[18px] font-medium text-ink-2">
											{impact.severityLabel}
										</span>
										<p class="mt-0.5 mb-0 text-14 leading-[20px] text-ink">
											{impact.description}
										</p>
										<p class="mt-1 mb-0 text-13 leading-[18px] text-ink-2">
											{homeCopy.weatherImpactRecommendationLabel}: {impact.recommendation}
										</p>
									</li>
								{/each}
							</ul>
						</li>
					{/each}
				</ul>
			</div>
		{/if}
	</div>
</section>
