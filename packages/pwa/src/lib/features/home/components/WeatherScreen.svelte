<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import PullToRefresh from '#lib/components/PullToRefresh.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import StatusEdge from '#lib/components/StatusEdge.svelte';
	import { authState } from '#lib/features/auth';
	import { apiErrorMessage } from '#lib/kernel/api';
	import { goBack } from '#lib/kernel/navigation/app-navigation';
	import { homeCopy } from '../constants';
	import {
		type WeatherDailyForecast,
		weatherLocationPresentation,
		weatherViewModel,
		weatherWarning,
	} from '../model';
	import { placeNameQueryOptions, weatherPositionQueryOptions, weatherQueryLocation, weatherQueryOptions } from '../queries';

	const household = $derived(authState.session?.household);
	const householdId = $derived(household?.householdId ?? null);
	const positionQuery = createQuery(() => weatherPositionQueryOptions());
	const weatherLocation = $derived(weatherQueryLocation(household, positionQuery.data));
	const placeQuery = createQuery(() => placeNameQueryOptions(positionQuery.data?.position));
	const locationPresentation = $derived(
		weatherLocationPresentation(
			household,
			positionQuery.data,
			positionQuery.isPending && weatherLocation === null,
			placeQuery.data,
		),
	);
	const weatherQuery = createQuery(() =>
		weatherQueryOptions(householdId, weatherLocation, householdId !== null && weatherLocation !== null),
	);
	const refresh = () => weatherQuery.refetch();
	const weather = $derived(weatherQuery.data ? weatherViewModel(weatherQuery.data) : null);
	const weatherError = $derived(weatherQuery.error ? apiErrorMessage(weatherQuery.error) : '');
	const loading = $derived(weatherQuery.isPending);
	const banner = $derived(weatherWarning(weather));
	const today = $derived(weather?.daily[0] ?? null);
</script>

<svelte:head>
	<title>NomoGreen AI - Thời tiết 7 ngày</title>
	<meta name="description" content="Dự báo thời tiết 7 ngày cho khu vườn của bạn." />
</svelte:head>

{#snippet dayIcon(day: WeatherDailyForecast)}
	<svg aria-hidden="true" width="28" height="28" viewBox="0 0 28 28" fill="none">
		{#if day.hasRain}
			<path
				d="M8.5 17.5a5 5 0 0 1 .6-9.9 6.6 6.6 0 0 1 12.6 2 4 4 0 0 1-.5 7.9z"
				fill="#B9D9EE"
			/>
			<path
				d="M10 20.5l-1 3M14.5 20.5l-1 3M19 20.5l-1 3"
				stroke="#0A6FC2"
				stroke-width="1.8"
				stroke-linecap="round"
			/>
		{:else if day.kind === 'cold'}
			<path
				d="M11 15.6V6.5a3 3 0 0 1 6 0v9.1a5.2 5.2 0 1 1-6 0z"
				fill="#E3F0F8"
				stroke="#4C93BF"
				stroke-width="1.6"
			/>
			<circle cx="14" cy="20" r="2.6" fill="#4C93BF" />
			<path d="M14 20v-5" stroke="#4C93BF" stroke-width="1.8" stroke-linecap="round" />
		{:else}
			<circle cx="14" cy="14" r="5.5" fill="#F5A623" />
			<path
				d="M14 3.5v2M14 22.5v2M3.5 14h2M22.5 14h2M6.6 6.6 8 8M20 20l1.4 1.4M6.6 21.4 8 20M20 8l1.4-1.4"
				stroke="#F5A623"
				stroke-width="1.8"
				stroke-linecap="round"
			/>
		{/if}
	</svg>
{/snippet}

<div class="ng-frame" style="background:#F6F9F7;color:#10261A;">
	<StatusEdge color="#F6F9F7" />
	<header
		style="position:absolute;left:0;right:0;top:0;z-index:5;padding:48px 12px 10px;background:#F6F9F7;display:flex;align-items:center;gap:8px;box-sizing:border-box;"
	>
		<button
			type="button"
			class="ng-btn"
			aria-label="Quay lại"
			onclick={() => goBack('/home')}
			style="width:44px;height:44px;border-radius:999px;background:#FFFFFF;box-shadow:0 1px 3px rgba(16,38,26,0.08);display:flex;align-items:center;justify-content:center;flex-shrink:0;"
		>
			<svg
				aria-hidden="true"
				width="22"
				height="22"
				viewBox="0 0 24 24"
				fill="none"
				stroke="#10261A"
				stroke-width="1.85"
				stroke-linecap="round"
				stroke-linejoin="round"
			>
				<path d="M15 18l-6-6 6-6" />
			</svg>
		</button>
		<h1 style="flex:1;margin:0;font-size:21px;line-height:28px;font-weight:600;">Thời tiết 7 ngày</h1>
	</header>

	<main
		style="position:absolute;left:0;right:0;top:102px;bottom:0;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:none;padding:6px 16px 30px;box-sizing:border-box;"
	>
		<PullToRefresh onRefresh={refresh} />
		{#if locationPresentation.failureNote && !positionQuery.isFetching}
			<div
				style="margin-bottom:12px;padding:10px 12px;border-radius:14px;background:#FFF6DF;display:flex;align-items:center;gap:8px;font-size:14px;line-height:19px;color:#7A4A00;"
			>
				<span style="flex:1;">{locationPresentation.failureNote}</span>
				<button
					type="button"
					class="ng-btn"
					onclick={() => void positionQuery.refetch()}
					style="min-height:36px;padding:0 12px;border-radius:999px;background:#FFFFFF;color:#1E8B3C;font-size:14px;font-weight:500;white-space:nowrap;"
				>
					{homeCopy.weatherGpsRetry}
				</button>
			</div>
		{/if}
		{#if loading}
			<div role="status" aria-label="Đang tải thời tiết" class="motion-safe:animate-pulse">
				<div
					style="padding:16px;border-radius:22px;background:linear-gradient(160deg, #E6F4FB 0%, #DDF0E4 100%);"
				>
					<Skeleton class="h-4 w-1/2 bg-white/75" />
					<div class="mt-3 flex min-h-[68px] items-center gap-3">
						<Skeleton class="size-16 shrink-0 bg-white/75" />
						<div class="flex flex-1 flex-col gap-3">
							<Skeleton class="h-9 w-28 bg-white/75" />
							<Skeleton class="h-4 w-40 bg-white/75" />
						</div>
					</div>
					<div class="mt-3 grid grid-cols-3 gap-2">
						{#each { length: 3 } as _, index (index)}
							<Skeleton class="h-[52px] rounded-block-sm! bg-white/75" />
						{/each}
					</div>
				</div>
				<Skeleton class="mt-3 h-[45px] w-full rounded-block! bg-line" />
				<div
					style="margin-top:12px;padding:4px 16px;background:#FFFFFF;border-radius:22px;box-shadow:0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07);"
				>
					{#each { length: 7 } as _, index (index)}
						<div
							class="grid min-h-16 grid-cols-[68px_28px_minmax(0,1fr)_60px] items-center gap-2"
						>
							<Skeleton class="h-4 w-14 bg-line" />
							<Skeleton class="size-7 bg-line" />
							<Skeleton class="h-4 w-4/5 bg-line" />
							<Skeleton class="h-4 w-full bg-line" />
						</div>
					{/each}
				</div>
			</div>
		{:else if weatherError || !weather || !weather.available}
			<div
				style="padding:16px;border-radius:22px;background:linear-gradient(160deg, #E6F4FB 0%, #DDF0E4 100%);"
			>
				<div style="font-size:17px;line-height:normal;font-weight:600;color:#10261A;">
					Không tải được thời tiết
				</div>
				<div style="margin-top:6px;font-size:15px;line-height:1.5;color:#3F5560;">
					{weatherError || weather?.summary || 'Chưa cập nhật được thời tiết cho địa bàn này.'}
				</div>
				<button
					type="button"
					class="ng-btn"
					onclick={() => void weatherQuery.refetch()}
					style="margin-top:14px;height:40px;padding:0 18px;border-radius:999px;background:#1E8B3C;color:#FFFFFF;font-size:15px;font-weight:500;"
				>
					Thử lại
				</button>
			</div>
		{:else}
			<section
				style="padding:16px;border-radius:22px;background:linear-gradient(160deg, #E6F4FB 0%, #DDF0E4 100%);box-sizing:border-box;"
			>
				<span
					style="display:flex;align-items:center;gap:6px;font-size:14px;line-height:normal;color:#3F5560;"
				>
					<svg
						aria-hidden="true"
						width="15"
						height="15"
						viewBox="0 0 24 24"
						fill="none"
						stroke="#3F5560"
						stroke-width="1.85"
						stroke-linecap="round"
						stroke-linejoin="round"
						style="flex-shrink:0;"
					>
						<path
							d="M20 10c0 5-5.5 10.2-7.4 11.8a1 1 0 0 1-1.2 0C9.5 20.2 4 15 4 10a8 8 0 0 1 16 0 M12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"
						/>
					</svg>
					{today?.weekday
						? `${locationPresentation.label} · ${today.weekday} ${today.date}`
						: locationPresentation.label}
				</span>
				<div style="margin-top:8px;display:flex;align-items:center;gap:12px;">
					<svg aria-hidden="true" width="64" height="64" viewBox="0 0 40 40" style="flex-shrink:0;">
						<circle cx="15" cy="14" r="7" fill="#F5A623" />
						<path
							d="M13 31a7 7 0 0 1 1-13.9A9 9 0 0 1 31 20a5.5 5.5 0 0 1 0 11z"
							fill="#D8EBF7"
						/>
					</svg>
					<span style="display:flex;flex-direction:column;min-width:0;">
						<b style="font-size:44px;line-height:50px;font-weight:500;">{weather.temp}</b>
						<span style="font-size:15px;line-height:normal;color:#3F5560;">
							{today ? `Hôm nay cao ${today.high} · thấp ${today.low}` : weather.summary}
						</span>
					</span>
				</div>
				<div
					style="margin-top:12px;display:grid;grid-template-columns:repeat(3, 1fr);gap:8px;"
				>
					{#each weather.metrics as metric (metric.label)}
						<span
							style="padding:9px 10px;border-radius:14px;background:rgba(255,255,255,0.75);display:flex;flex-direction:column;"
						>
							<span style="font-size:12px;line-height:normal;color:#5F6F66;">{metric.label}</span>
							<b style="font-size:16px;line-height:normal;font-weight:600;">{metric.value}</b>
						</span>
					{/each}
				</div>
			</section>

			<div
				style="margin-top:12px;padding:12px 14px;border-radius:16px;background:#FFF6DF;display:flex;gap:10px;align-items:flex-start;"
			>
				<svg
					aria-hidden="true"
					width="20"
					height="20"
					viewBox="0 0 24 24"
					fill="none"
					stroke="#9A5B00"
					stroke-width="1.9"
					stroke-linecap="round"
					stroke-linejoin="round"
					style="flex-shrink:0;"
				>
					<path
						d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z M12 9v4 M12 17h.01"
					/>
				</svg>
				<span style="flex:1;font-size:15px;line-height:21px;">
					{#if banner}
						<b style="font-weight:600;">{banner.title}:</b> {banner.description}
						{#if banner.recommendation}
							{banner.recommendation}
						{/if}
					{:else}
						Hiện không có cảnh báo thời tiết.
					{/if}
				</span>
			</div>

			<section
				style="margin-top:12px;padding:4px 16px;background:#FFFFFF;border-radius:22px;box-shadow:0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07);box-sizing:border-box;"
			>
				{#if weather.daily.length > 0}
					{#each weather.daily as day, index (day.date || day.day)}
						<div
							data-testid="forecast-day"
							style="display:grid;grid-template-columns:68px 28px minmax(0, 1fr) auto;align-items:center;gap:8px;min-height:64px;border-bottom:{index ===
							weather.daily.length - 1
								? '0'
								: '1px solid #EEF3EF'};"
						>
							<span style="display:flex;flex-direction:column;gap:2px;">
								<b style="font-size:15px;line-height:20px;font-weight:600;white-space:nowrap;"
									>{day.day}</b
								>
								<span style="font-size:13px;line-height:17px;color:#5F6F66;">{day.date}</span>
							</span>
							{@render dayIcon(day)}
							<span style="display:flex;flex-direction:column;gap:2px;min-width:0;">
								<span style="font-size:15px;line-height:20px;">{day.condition}</span>
								<span
									style="font-size:13px;line-height:17px;color:{day.hasRain ? '#0A6FC2' : '#5F6F66'};"
								>
									{day.rainDetail}
								</span>
							</span>
							<span
								style="display:flex;gap:6px;font-size:17px;line-height:22px;font-variant-numeric:tabular-nums;white-space:nowrap;"
							>
								<b style="min-width:27px;text-align:right;font-weight:600;">{day.high}</b>
								<span style="min-width:27px;text-align:right;color:#6B7A71;">{day.low}</span>
							</span>
						</div>
					{/each}
				{:else}
					<div style="padding:16px 0;font-size:14px;line-height:normal;color:#5F6F66;">
						Chưa có dự báo 7 ngày.
					</div>
				{/if}
			</section>
		{/if}
	</main>
</div>
