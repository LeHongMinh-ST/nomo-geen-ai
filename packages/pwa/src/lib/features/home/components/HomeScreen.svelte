<script lang="ts">
	import { onMount } from 'svelte';
	import { NgIcon, PrimaryBottomNav } from '#lib/components';
	import { authState, refreshHousehold } from '#lib/features/auth';
	import { api, apiErrorMessage } from '#lib/kernel/api';
	import { goto } from '$app/navigation';
	import { asset } from '$app/paths';
	import { page } from '$app/state';
	import {
		resolveLocationLabel,
		type WeatherView,
		weatherViewModel,
		weatherWarning,
	} from '../model';
	import { getScanField, parseScanField, type ScanField } from '../scan-mode.svelte';

	let weather = $state<WeatherView | null>(null);
	let weatherError = $state('');
	let unreadCount = $state(0);

	const household = $derived(authState.session?.household);
	const userName = $derived(household?.displayName?.trim() || 'Người dùng NomoGreen');
	const avatarInitial = $derived(userName.charAt(0).toUpperCase() || 'N');
	const locationLabel = $derived(
		household ? resolveLocationLabel(household.provinceCode, household.communeCode) : 'Chưa cập nhật địa bàn',
	);
	const greeting = $derived.by(() => {
		const hour = new Date().getHours();
		if (hour < 11) return 'Chào buổi sáng,';
		if (hour < 18) return 'Chào buổi chiều,';
		return 'Chào buổi tối,';
	});
	const weatherHumidity = $derived(
		weather?.metrics.find((metric) => metric.label.includes('Độ ẩm'))?.value ?? '--',
	);
	const weatherRain = $derived(
		weather?.metrics.find((metric) => metric.label.includes('Mưa'))?.value ?? '--',
	);
	const warning = $derived(weatherWarning(weather));

	onMount(() => {
		const taskId = page.url.searchParams.get('taskId')?.trim();
		if (taskId) {
			void goto(`/farm?taskId=${encodeURIComponent(taskId)}`, { replaceState: true });
			return;
		}
		void refreshHousehold().catch(() => {});
		void api
			.currentWeather()
			.then((response) => {
				weather = weatherViewModel(response);
			})
			.catch((cause) => {
				weatherError = apiErrorMessage(cause);
			});
		void api
			.listNotifications()
			.then((response) => {
				unreadCount = response.unreadCount;
			})
			.catch(() => {});
	});

	interface ScanVariant {
		image: string;
		imageAlign: 'xMidYMid' | 'xMidYMin';
		ariaLabel: string;
		statusLabel: string;
		statusColor: string;
		categoryLabel: string;
		categoryColor: string;
	}

	const variants: Record<ScanField, ScanVariant> = {
		crop: {
			image: asset('mock/scan-crop.jpg'),
			imageAlign: 'xMidYMid',
			ariaLabel: 'Quét lá cây, phát hiện đốm vàng',
			statusLabel: 'Phát hiện đốm vàng',
			statusColor: '#8A5A00',
			categoryLabel: 'Trồng trọt',
			categoryColor: '#3F7D3A',
		},
		livestock: {
			image: asset('mock/scan-livestock.jpg'),
			imageAlign: 'xMidYMid',
			ariaLabel: 'Quét đàn gà, đang phân tích',
			statusLabel: 'Đang phân tích đàn gà',
			statusColor: '#3F7D3A',
			categoryLabel: 'Chăn nuôi',
			categoryColor: '#8A5A00',
		},
		aquaculture: {
			image: asset('mock/scan-fish.jpg'),
			imageAlign: 'xMidYMin',
			ariaLabel: 'Quét đàn cá, đang phân tích',
			statusLabel: 'Đang phân tích đàn cá',
			statusColor: '#2F5FA8',
			categoryLabel: 'Thuỷ sản',
			categoryColor: '#2F5FA8',
		},
	};

	const routeField = $derived.by((): ScanField | undefined => {
		const segments = page.url.pathname.split('/').filter(Boolean);
		const fromPath = segments[0] === 'home' && segments[1] ? parseScanField(segments[1]) : undefined;
		return (
			fromPath ??
			parseScanField(page.url.searchParams.get('scan')) ??
			parseScanField(page.url.searchParams.get('field'))
		);
	});
	const field = $derived(routeField ?? getScanField());
	const scan = $derived(variants[field]);
</script>

<svelte:head>
	<title>NomoGreen AI - Quét {field === 'crop' ? 'trồng trọt' : field === 'livestock' ? 'chăn nuôi' : 'thuỷ sản'}</title>
	<meta name="description" content="Trang chủ NomoGreen AI" />
</svelte:head>

<div class="ng-frame" style="background:rgb(245,248,241);">
	<svg
		width="100%"
		height="210"
		viewBox="0 0 390 210"
		preserveAspectRatio="xMidYMid slice"
		aria-hidden="true"
		style="position:absolute;left:0;top:0;"
	>
		<defs>
			<linearGradient id="ng-home-hd" x1="0" y1="0" x2="0" y2="1">
				<stop offset="0" stop-color="#2A5E27" />
				<stop offset="1" stop-color="#3F7D3A" />
			</linearGradient>
		</defs>
		<rect width="390" height="210" fill="url(#ng-home-hd)" />
		<circle cx="326" cy="46" r="56" fill="#F5B82E" opacity="0.18" />
		<circle cx="326" cy="46" r="34" fill="#F5B82E" opacity="0.9" />
		<path
			d="M0 0 C10 -12 26 -12 34 0 C26 12 10 12 0 0Z"
			fill="#FFFFFF"
			opacity="0.22"
			transform="translate(40 40) rotate(-20)"
		/>
		<path
			d="M0 0 C10 -12 26 -12 34 0 C26 12 10 12 0 0Z"
			fill="#FFFFFF"
			opacity="0.14"
			transform="translate(96 26) rotate(12)"
		/>
		<path d="M0 150 Q100 120 200 145 T390 140 L390 210 L0 210 Z" fill="#4E9446" opacity="0.85" />
		<path d="M0 176 Q120 150 230 172 T390 166 L390 210 L0 210 Z" fill="#5FA553" />
		<path d="M0 192 Q90 184 180 190 T390 186 L390 210 L0 210 Z" fill="#74B35F" />
	</svg>

	<button
		type="button"
		class="ng-btn"
		aria-label="Ảnh đại diện"
		onclick={() => void goto('/profile')}
		style="position:absolute;left:20px;top:58px;width:44px;height:44px;border-radius:50%;background:rgb(255,255,255);display:flex;align-items:center;justify-content:center;box-shadow:rgba(0,0,0,0.08) 0 2px 8px;"
	>
		<span
			style="width:44px;height:44px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:rgb(238,247,232);color:rgb(63,125,58);font-size:18px;font-weight:600;"
			aria-hidden="true">{avatarInitial}</span
		>
	</button>
	<div style="position:absolute;left:76px;top:56px;">
		<div style="font-size:15px;line-height:22px;font-weight:400;color:rgba(255,255,255,0.92);">{greeting}</div>
		<div style="font-size:24px;line-height:32px;font-weight:600;color:rgb(255,255,255);">{userName}</div>
		<div
			style="margin-top:2px;display:flex;align-items:center;gap:4px;font-size:13px;line-height:18px;font-weight:400;color:rgba(255,255,255,0.92);"
		>
			<NgIcon name="pin" size={14} stroke="#FFFFFF" />
			{locationLabel}
		</div>
	</div>
	<button
		type="button"
		class="ng-btn"
		aria-label={unreadCount > 0 ? `Thông báo, ${unreadCount} tin mới` : 'Thông báo'}
		onclick={() => void goto('/notifications')}
		style="position:absolute;right:20px;top:58px;width:44px;height:44px;border-radius:50%;background:rgb(255,255,255);display:flex;align-items:center;justify-content:center;box-shadow:rgba(0,0,0,0.08) 0 2px 8px;"
	>
		<NgIcon name="bell" size={22} stroke="#33432F" />
		{#if unreadCount > 0}
			<div
				style="position:absolute;right:-2px;top:-2px;min-width:20px;height:20px;box-sizing:border-box;padding:0 5px;border-radius:10px;background:rgb(229,72,77);color:rgb(255,255,255);font-size:12px;font-weight:600;display:flex;align-items:center;justify-content:center;border:2px solid rgb(245,248,241);"
			>
				{unreadCount > 99 ? '99+' : unreadCount}
			</div>
		{/if}
	</button>

	<div
		style="position:absolute;left:16px;right:16px;top:132px;display:flex;flex-direction:column;gap:30px;"
	>
	<div
		style="box-sizing:border-box;background:rgb(255,255,255);border-radius:20px;padding:16px 18px;box-shadow:rgba(30,60,30,0.06) 0 4px 16px;"
	>
		<div style="display:flex;justify-content:space-between;align-items:center;">
			<div style="font-size:20px;line-height:28px;font-weight:600;">Thời tiết</div>
			<button
				type="button"
				class="ng-btn"
				onclick={() => void goto('/weather')}
				style="font-size:15px;font-weight:500;color:rgb(74,92,71);">Xem 7 ngày ›</button
			>
		</div>
		<div style="margin-top:6px;display:flex;justify-content:space-between;align-items:center;">
			<div style="display:flex;align-items:center;gap:10px;">
				<svg width="46" height="46" viewBox="0 0 48 48" aria-hidden="true">
					<circle cx="18" cy="16" r="9" fill="#F5B82E" />
					<path d="M14 36h22a7 7 0 0 0 0-14 9 9 0 0 0-17-2 6 6 0 0 0-5 16z" fill="#E9EEF2" />
				</svg>
				<div>
					<div style="font-size:36px;font-weight:600;line-height:1;">{weather?.temp ?? '--°C'}</div>
					<div style="margin-top:2px;font-size:15px;font-weight:400;color:rgb(74,92,71);">
						{weather?.summary ?? (weatherError || 'Đang tải thời tiết…')}
					</div>
				</div>
			</div>
			<div style="text-align:right;font-size:15px;line-height:1.55;color:rgb(74,92,71);">
				<div>Độ ẩm <b style="color:rgb(31,42,31);">{weatherHumidity}</b></div>
				<div>Mưa <b style="color:rgb(31,42,31);">{weatherRain}</b></div>
			</div>
		</div>
		<div
			style="margin-top:12px;display:flex;gap:10px;align-items:flex-start;background:rgb(255,246,214);border-radius:14px;padding:10px 14px;"
		>
			<span style="flex:0 0 auto;margin-top:1px;display:flex;">
				<NgIcon name="alert" size={20} stroke="#8A5A00" />
			</span>
				<div style="font-size:15px;line-height:1.45;color:rgb(31,42,31);">
					{#if warning}
						<b>{warning.title}:</b> {warning.description}
					{:else if weather?.available}
						Hiện không có cảnh báo thời tiết.
					{:else}
						{weather?.summary ?? (weatherError || 'Đang tải thời tiết…')}
					{/if}
				</div>
		</div>
	</div>

	<div
		style="box-sizing:border-box;background:rgb(255,255,255);border-radius:20px;padding:18px 20px 20px;box-shadow:rgba(30,60,30,0.06) 0 4px 16px;text-align:center;"
	>
		<div style="display:flex;justify-content:space-between;align-items:center;">
			<div style="font-size:20px;line-height:28px;font-weight:600;">Quét sâu bệnh</div>
			<button
				type="button"
				class="ng-btn"
				onclick={() => void goto('/diagnosis?view=history')}
				style="font-size:15px;font-weight:500;color:rgb(74,92,71);">Lịch sử ›</button
			>
		</div>
		<div
			style="margin-top:6px;position:relative;height:220px;border-radius:18px;overflow:hidden;background:rgb(238,247,232);"
		>
			<svg
				width="100%"
				height="100%"
				viewBox="0 -35 318 220"
				preserveAspectRatio="xMidYMid slice"
				aria-label={scan.ariaLabel}
				role="img"
			>
				<image
					href={scan.image}
					x="0"
					y="-35"
					width="318"
					height="220"
					preserveAspectRatio="{scan.imageAlign} slice"
				/>
				<rect x="0" y="-35" width="318" height="220" fill="rgba(10,30,10,0.12)" />
				<path
					d="M36 36 V16 H56 M262 16 H282 V36 M282 114 V134 H262 M56 134 H36 V114"
					fill="none"
					stroke="#A8E68A"
					stroke-width="4"
					stroke-linecap="round"
				></path>
				<rect class="ng-sweep" x="44" y="48" width="230" height="2" fill="#A8E68A"></rect>
				<rect x="66" y="20" width="186" height="24" rx="12" fill="#FFFFFF"></rect>
				<text
					x="159"
					y="36"
					text-anchor="middle"
					font-size="12"
					font-weight="600"
					fill={scan.statusColor}
					font-family="-apple-system, BlinkMacSystemFont, 'SF Pro Display', sans-serif">{scan.statusLabel}</text
				>
				<rect x="109" y="150" width="100" height="22" rx="11" fill="#FFFFFF"></rect>
				<text
					x="159"
					y="165"
					text-anchor="middle"
					font-size="12"
					font-weight="600"
					fill={scan.categoryColor}
					font-family="-apple-system, BlinkMacSystemFont, 'SF Pro Display', sans-serif">{scan.categoryLabel}</text
				>
			</svg>
		</div>
		<button
			type="button"
			class="ng-btn"
			onclick={() => void goto(`/diagnosis?field=${field}`)}
			style="margin:24px auto 0;width:200px;height:56px;box-sizing:border-box;border-radius:28px;background:rgb(63,125,58);color:rgb(255,255,255);display:flex;align-items:center;justify-content:center;gap:10px;font-size:17px;font-weight:500;box-shadow:rgba(63,125,58,0.3) 0 6px 14px;"
		>
			<NgIcon name="camera" size={22} stroke="#FFFFFF" />
			Chụp ảnh
		</button>
	</div>
	</div>

	<PrimaryBottomNav active="home" />
</div>
