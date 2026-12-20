<script lang="ts">
	import { onMount } from 'svelte';
	import { type WeatherView, weatherViewModel, weatherWarning } from '#lib/features/home';
	import { api, apiErrorMessage } from '#lib/kernel/api';
	import { goBack } from '#lib/kernel/navigation/app-navigation';
	import NgIcon from './NgIcon.svelte';

	let weather = $state<WeatherView | null>(null);
	let weatherError = $state('');
	let loading = $state(true);

	const banner = $derived(weatherWarning(weather));
	const today = $derived(weather?.daily[0] ?? null);

	async function loadWeather(): Promise<void> {
		loading = true;
		weatherError = '';
		try {
			weather = weatherViewModel(await api.currentWeather());
		} catch (cause) {
			weatherError = apiErrorMessage(cause);
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		void loadWeather();
	});
</script>

<svelte:head>
	<title>NomoGreen AI - Thời tiết 7 ngày</title>
	<meta name="description" content="Dự báo thời tiết 7 ngày cho khu vườn của bạn." />
</svelte:head>

<div class="ng-frame">
	<div
		style="position:absolute;left:0;right:0;top:52px;height:44px;display:flex;align-items:center;padding:0 16px;gap:12px;"
	>
		<button
			type="button"
			class="ng-btn"
			aria-label="Quay lại"
			onclick={() => goBack('/home')}
			style="width:36px;height:36px;border-radius:50%;background:rgb(255,255,255);display:flex;align-items:center;justify-content:center;box-shadow:rgba(0,0,0,0.08) 0 2px 8px;"
		>
			<NgIcon name="chevron-left" size={18} stroke="#1F2A1F" strokeWidth={2.2} />
		</button>
		<h1 style="margin:0;font-size:20px;font-weight:600;color:#1f2a1f;">Thời tiết 7 ngày</h1>
	</div>

	<div
		style="position:absolute;inset:112px 0 0;overflow-y:auto;overscroll-behavior:contain;padding:0 16px 24px;"
	>
		{#if loading}
			<div
				role="status"
				style="box-sizing:border-box;background:rgb(255,255,255);border-radius:22px;padding:20px 18px;box-shadow:rgba(30,60,30,0.06) 0 4px 16px;color:rgb(74,92,71);"
			>
				Đang tải thời tiết…
			</div>
		{:else if weatherError || !weather || !weather.available}
			<div
				style="box-sizing:border-box;background:rgb(255,255,255);border-radius:22px;padding:20px 18px;box-shadow:rgba(30,60,30,0.06) 0 4px 16px;"
			>
				<div style="font-size:17px;font-weight:600;color:#1f2a1f;">Không tải được thời tiết</div>
				<div style="margin-top:6px;font-size:15px;line-height:1.5;color:rgb(74,92,71);">
					{weatherError || weather?.summary || 'Chưa cập nhật được thời tiết cho địa bàn này.'}
				</div>
				<button
					type="button"
					class="ng-btn"
					onclick={() => void loadWeather()}
					style="margin-top:14px;height:40px;padding:0 18px;border-radius:20px;background:rgb(63,125,58);color:rgb(255,255,255);font-size:15px;font-weight:500;"
				>
					Thử lại
				</button>
			</div>
		{:else}
			<div
				style="box-sizing:border-box;background:rgb(255,255,255);border-radius:22px;padding:16px 18px;box-shadow:rgba(30,60,30,0.06) 0 4px 16px;"
			>
				<div
					style="display:flex;align-items:center;gap:6px;font-size:14px;font-weight:600;color:rgb(74,92,71);"
				>
					<NgIcon name="pin" size={14} stroke="#4A5C47" />
					{weather.locationLabel}{#if today?.weekday} · {today.weekday} {today.date}{/if}
				</div>
				<div style="margin-top:8px;display:flex;justify-content:space-between;align-items:center;">
					<div style="display:flex;align-items:center;gap:10px;">
						<svg width="52" height="52" viewBox="0 0 48 48" aria-hidden="true">
							<circle cx="18" cy="16" r="9" fill="#F5B82E" />
							<path d="M14 36h22a7 7 0 0 0 0-14 9 9 0 0 0-17-2 6 6 0 0 0-5 16z" fill="#E9EEF2" />
						</svg>
						<div>
							<div style="font-size:42px;font-weight:600;line-height:1;">{weather.temp}</div>
							<div style="margin-top:2px;font-size:15px;color:rgb(74,92,71);">
								{#if today}
									Cao {today.high} · Thấp {today.low}
								{:else}
									{weather.summary}
								{/if}
							</div>
						</div>
					</div>
				</div>
				<div style="margin-top:12px;display:flex;gap:8px;">
					{#each weather.metrics as metric (metric.label)}
						<div
							style="flex:1;background:rgb(238,247,232);border-radius:12px;padding:8px 10px;font-size:13px;color:rgb(74,92,71);"
						>
							{metric.label} <b style="color:rgb(31,42,31);">{metric.value}</b>
						</div>
					{/each}
				</div>
			</div>

			<div
				style="margin-top:12px;display:flex;gap:10px;align-items:flex-start;background:rgb(255,246,214);border-radius:16px;padding:12px 14px;"
			>
				<span style="flex:0 0 auto;margin-top:1px;display:flex;">
					<NgIcon name="alert" size={20} stroke="#8A5A00" />
				</span>
				<div style="font-size:14px;line-height:1.45;color:rgb(31,42,31);">
					{#if banner}
						<b>{banner.title}:</b> {banner.description}
						{#if banner.recommendation}
							{banner.recommendation}
						{/if}
					{:else}
						Hiện không có cảnh báo thời tiết.
					{/if}
				</div>
			</div>

			<div
				style="margin-top:12px;box-sizing:border-box;background:rgb(255,255,255);border-radius:22px;padding:6px 18px;box-shadow:rgba(30,60,30,0.06) 0 4px 16px;"
			>
				{#if weather.daily.length > 0}
					{#each weather.daily as day (day.date || day.day)}
						<div class="ng-w-row">
							<div class="ng-w-day">{day.day}<small>{day.date}</small></div>
							<div class="ng-w-rain">{day.rainProbability}</div>
							<div class="ng-w-temp">{day.high} <span>{day.low}</span></div>
							<div class="ng-w-tip">{day.condition}</div>
						</div>
					{/each}
				{:else}
					<div style="padding:16px 0;font-size:14px;color:rgb(74,92,71);">
						Chưa có dự báo 7 ngày.
					</div>
				{/if}
			</div>

			<div
				style="margin-top:12px;font-size:13px;line-height:1.5;color:rgb(122,138,118);text-align:center;"
			>
				{#if weather.updatedAtLabel}
					Dự báo cập nhật lúc {weather.updatedAtLabel}{#if weather.sourceLabel} · Nguồn
						{weather.sourceLabel}{/if}.
				{:else}
					Dự báo thời tiết theo dữ liệu máy chủ.
				{/if}
			</div>
		{/if}
	</div>
</div>
