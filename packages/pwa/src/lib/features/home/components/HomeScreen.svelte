<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { onMount } from 'svelte';
	import { PrimaryBottomNav, StatusEdge } from '#lib/components';
	import PullToRefresh from '#lib/components/PullToRefresh.svelte';
	import { authState } from '#lib/features/auth';
	import { notificationsQueryOptions } from '#lib/features/notifications';
	import { apiErrorMessage } from '#lib/kernel/api';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import {
		type CareGroupView,
		type CareTaskView,
		careTodayViewModel,
		weatherLocationPresentation,
		weatherViewModel,
		weatherWarning,
	} from '../model';
	import {
		careTodayQueryOptions,
		placeNameQueryOptions,
		weatherPositionQueryOptions,
		weatherQueryLocation,
		weatherQueryOptions,
	} from '../queries';
	import { getScanField, parseScanField, type ScanField } from '../scan-mode.svelte';

	const household = $derived(authState.session?.household);
	const householdId = $derived(household?.householdId ?? null);
	const userName = $derived(household?.displayName?.trim() || 'Người dùng NomoGreen');
	const avatarInitial = $derived(userName.charAt(0).toUpperCase() || 'N');
	const greeting = $derived.by(() => {
		const hour = new Date().getHours();
		if (hour < 11) return 'Chào buổi sáng,';
		if (hour < 18) return 'Chào buổi chiều,';
		return 'Chào buổi tối,';
	});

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
	const locationLabel = $derived(locationPresentation.label);
	const weatherQuery = createQuery(() =>
		weatherQueryOptions(householdId, weatherLocation, householdId !== null && weatherLocation !== null),
	);
	const careQuery = createQuery(() => careTodayQueryOptions(householdId));
	const notificationsQuery = createQuery(() => notificationsQueryOptions(householdId));
	const refresh = () =>
		Promise.all([weatherQuery.refetch(), careQuery.refetch(), notificationsQuery.refetch()]);

	const weather = $derived(weatherQuery.data ? weatherViewModel(weatherQuery.data) : null);
	const weatherError = $derived(weatherQuery.error ? apiErrorMessage(weatherQuery.error) : '');
	const weatherHumidity = $derived(
		weather?.metrics.find((metric) => metric.label.includes('Độ ẩm'))?.value ?? '--',
	);
	const weatherRain = $derived(
		weather?.metrics.find((metric) => metric.label.includes('Mưa'))?.value ?? '--',
	);
	const warning = $derived(weatherWarning(weather));
	const unreadCount = $derived(notificationsQuery.data?.unreadCount ?? 0);
	const careGroups = $derived.by((): CareGroupView[] => {
		const response = careQuery.data;
		if (!response) return [];
		const { groups } = careTodayViewModel(response);
		return (['overdue', 'today', 'tomorrow'] as const)
			.map((key) => groups.find((group) => group.key === key))
			.filter((group) => group !== undefined && group.tasks.length > 0) as CareGroupView[];
	});

	onMount(() => {
		const taskId = page.url.searchParams.get('taskId')?.trim();
		if (taskId) {
			void goto(`/farm?taskId=${encodeURIComponent(taskId)}`, { replaceState: true });
		}
	});

	const slides: Array<{
		field: ScanField;
		photo: string;
		alt: string;
		hint: string;
	}> = [
		{
			field: 'crop',
			photo: '/mock-photos/leaf.jpg',
			alt: 'Lá cải có đốm vàng',
			hint: 'Phát hiện đốm vàng trên lá',
		},
		{
			field: 'livestock',
			photo: '/mock-photos/chicken.jpg',
			alt: 'Đàn gà thả vườn',
			hint: 'Đang phân tích đàn gà',
		},
		{
			field: 'aquaculture',
			photo: '/mock-photos/fish.jpg',
			alt: 'Cá trong ao',
			hint: 'Đang phân tích đàn cá',
		},
	];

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
	const fieldIndex = $derived(Math.max(0, slides.findIndex((slide) => slide.field === field)));

	function careSubtitle(task: CareTaskView): string {
		if (task.status === 'done') {
			return `Đã xong lúc ${task.timeLabel}`;
		}
		return [task.timeLabel, task.targetName, task.note].filter(Boolean).join(' · ');
	}

	function careIconPath(action: CareTaskView['action']): string {
		if (action === 'spray') {
			return 'M8 4h5v4H8z M10.5 8v3 M7 11h7l1 10H6z M16 6h3 M17 3l2 1.5 M17 9l2-1.5';
		}
		return 'M12 3c3.5 4.5 6 7.6 6 10.5a6 6 0 0 1-12 0C6 10.6 8.5 7.5 12 3z';
	}
</script>

<svelte:head>
	<title>NomoGreen AI - Quét {field === 'crop' ? 'trồng trọt' : field === 'livestock' ? 'chăn nuôi' : 'thuỷ sản'}</title>
	<meta name="description" content="Trang chủ NomoGreen AI" />
</svelte:head>

<style>
	@keyframes ng-home-slide {
		0%,
		28% {
			transform: translateX(0);
		}
		33%,
		61% {
			transform: translateX(-33.3333%);
		}
		66%,
		94% {
			transform: translateX(-66.6667%);
		}
		100% {
			transform: translateX(0);
		}
	}
	@keyframes ng-home-dot {
		0%,
		30% {
			width: 20px;
			background: #2e9e47;
		}
		34%,
		100% {
			width: 8px;
			background: #cfd9d2;
		}
	}
	.ng-home-track {
		animation: ng-home-slide 9s ease-in-out infinite;
	}
	.ng-home-dot {
		animation: ng-home-dot 9s ease-in-out infinite;
	}
	@media (prefers-reduced-motion: reduce) {
		.ng-home-track,
		.ng-home-dot {
			animation: none;
		}
	}
</style>

<div class="ng-frame" style="background:#F6F9F7;color:#10261A;">
	<StatusEdge color="#EEF7FC" />
	<main
		style="position:absolute;inset:0;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:none;padding-bottom:120px;box-sizing:border-box;background:#F6F9F7;"
	>
		<PullToRefresh onRefresh={refresh} />
		<header style="position:relative;height:240px;">
			<svg
				aria-hidden="true"
				width="390"
				height="250"
				viewBox="0 0 390 250"
				style="position:absolute;left:0;top:0;"
			>
				<defs>
					<linearGradient id="ng-home-sky" x1="0" y1="0" x2="0" y2="1">
						<stop offset="0" stop-color="#EEF7FC" />
						<stop offset="1" stop-color="#D3ECF8" />
					</linearGradient>
				</defs>
				<rect width="390" height="250" fill="url(#ng-home-sky)" />
				<circle cx="262" cy="62" r="34" fill="#FFF8DC" opacity="0.6" />
				<circle cx="262" cy="62" r="22" fill="#FFEFB8" />
				<g fill="#FFFFFF">
					<ellipse cx="62" cy="40" rx="50" ry="13" />
					<ellipse cx="88" cy="31" rx="26" ry="13" />
					<ellipse cx="318" cy="30" rx="54" ry="12" />
					<ellipse cx="342" cy="22" rx="26" ry="12" />
				</g>
			</svg>
			<svg
				aria-hidden="true"
				width="390"
				height="150"
				viewBox="0 0 390 150"
				style="position:absolute;left:0;top:100px;"
			>
				<path
					d="M0 52 C50 30 95 26 140 40 C185 20 240 14 290 32 C330 22 365 24 390 30 V150 H0Z"
					fill="#CFE6D8"
				/>
				<path d="M0 74 C70 52 140 56 210 70 C270 58 330 52 390 62 V150 H0Z" fill="#B5D98E" />
				<g>
					<rect x="50.5" y="58" width="3" height="12" fill="#8C6A3E" />
					<circle cx="52" cy="54" r="9" fill="#3F8F3A" />
					<rect x="68.5" y="58" width="3" height="9" fill="#8C6A3E" />
					<circle cx="70" cy="55" r="7" fill="#5FAF4E" />
					<rect x="302.5" y="52" width="3" height="12" fill="#8C6A3E" />
					<circle cx="304" cy="48" r="9" fill="#3F8F3A" />
					<rect x="320.5" y="53" width="3" height="9" fill="#8C6A3E" />
					<circle cx="322" cy="50" r="7" fill="#5FAF4E" />
				</g>
				<path d="M0 96 C90 84 200 86 390 92 V150 H0Z" fill="#D3E5A8" />
				<path
					d="M0 106 C100 96 220 98 390 103 M0 116 C110 107 230 109 390 114"
					fill="none"
					stroke="#BCD48A"
					stroke-width="2"
				/>
				<path
					d="M0 118 C40 110 80 112 120 117 C170 109 220 110 270 116 C320 110 360 111 390 114 V150 H0Z"
					fill="#7DBB48"
				/>
			</svg>

			<div
				style="position:absolute;left:16px;right:16px;top:max(52px, calc(env(safe-area-inset-top, 0px) + 12px));display:flex;align-items:center;gap:10px;"
			>
				<button
					type="button"
					class="ng-btn"
					aria-label="Ảnh đại diện"
					onclick={() => void goto('/farm')}
					style="width:48px;height:48px;border-radius:999px;background:#FFFFFF;border:2px solid #FFFFFF;box-shadow:0 2px 8px rgba(16,38,26,0.08);box-sizing:border-box;flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:18px;font-weight:600;color:#1B7A34;"
				>
					<span aria-hidden="true">{avatarInitial}</span>
				</button>
				<div style="flex:1;min-width:0;display:flex;flex-direction:column;">
					<span style="font-size:14px;line-height:20px;color:#3F5560;">{greeting}</span>
					<span style="font-size:20px;line-height:26px;font-weight:600;">{userName}</span>
					<span
						style="display:flex;align-items:center;gap:4px;font-size:13px;line-height:18px;color:#3F5560;"
					>
						<svg
							aria-hidden="true"
							width="14"
							height="14"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="1.75"
							stroke-linecap="round"
							stroke-linejoin="round"
						>
							<path
								d="M20 10c0 5-5.5 10.2-7.4 11.8a1 1 0 0 1-1.2 0C9.5 20.2 4 15 4 10a8 8 0 0 1 16 0 M12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"
							/>
						</svg>
						{locationLabel}
					</span>
				</div>
				<button
					type="button"
					class="ng-btn"
					aria-label={unreadCount > 0 ? `Thông báo, ${unreadCount} tin mới` : 'Thông báo'}
					onclick={() => void goto('/notifications')}
					style="position:relative;width:44px;height:44px;border-radius:999px;background:#FFFFFF;display:flex;align-items:center;justify-content:center;flex-shrink:0;"
				>
					<svg
						aria-hidden="true"
						width="22"
						height="22"
						viewBox="0 0 24 24"
						fill="none"
						stroke="#10261A"
						stroke-width="1.75"
						stroke-linecap="round"
						stroke-linejoin="round"
					>
						<path
							d="M10.27 21a2 2 0 0 0 3.46 0 M3.26 15.33A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.67C19.41 13.96 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.41 5.96-2.74 7.33"
						/>
					</svg>
					{#if unreadCount > 0}
						<span
							style="position:absolute;top:2px;right:0;min-width:18px;height:18px;padding:0 5px;box-sizing:border-box;border-radius:999px;background:#E5484D;border:1.5px solid #FFFFFF;color:#FFFFFF;font-size:11px;line-height:15px;font-weight:700;display:flex;align-items:center;justify-content:center;"
						>
							{unreadCount > 99 ? '99+' : unreadCount}
						</span>
					{/if}
				</button>
			</div>
		</header>

		<section
			style="position:relative;z-index:2;margin:-76px 20px 0;padding:14px 16px 16px;background:#FFFFFF;border-radius:22px;box-shadow:0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07);"
		>
			<div style="display:flex;justify-content:space-between;align-items:center;">
				<h2 style="margin:0;font-size:19px;line-height:normal;font-weight:600;">Thời tiết</h2>
				<button
					type="button"
					class="ng-btn"
					onclick={() => void goto('/weather')}
					style="min-height:40px;display:flex;align-items:center;gap:2px;font-size:14px;color:#5F6F66;"
				>
					Xem 7 ngày
					<svg
						aria-hidden="true"
						width="16"
						height="16"
						viewBox="0 0 24 24"
						fill="none"
						stroke="#5F6F66"
						stroke-width="1.85"
						stroke-linecap="round"
						stroke-linejoin="round"
					>
						<path d="M9 18l6-6-6-6" />
					</svg>
				</button>
			</div>
			<div style="display:flex;align-items:center;gap:10px;">
				<svg aria-hidden="true" width="52" height="52" viewBox="0 0 40 40">
					<circle cx="15" cy="14" r="7" fill="#F5A623" />
					<path
						d="M13 31a7 7 0 0 1 1-13.9A9 9 0 0 1 31 20a5.5 5.5 0 0 1 0 11z"
						fill="#D8EBF7"
					/>
				</svg>
				<span style="flex:1;display:flex;flex-direction:column;min-width:0;">
					<b style="font-size:34px;line-height:40px;font-weight:500;">{weather?.temp ?? '--°C'}</b>
					<span style="font-size:14px;line-height:normal;color:#3F5560;">
						{weather?.summary ?? (weatherError || 'Đang tải thời tiết…')}
					</span>
					{#if locationPresentation.failureNote}
						<span style="font-size:12px;line-height:16px;color:#9A5B00;">
							{locationPresentation.failureNote}
						</span>
					{/if}
				</span>
				<span
					style="display:flex;flex-direction:column;gap:4px;font-size:14px;line-height:normal;color:#3F5560;text-align:right;"
				>
					<span>Độ ẩm <b style="font-weight:600;color:#10261A;">{weatherHumidity}</b></span>
					<span>Mưa <b style="font-weight:600;color:#10261A;">{weatherRain}</b></span>
				</span>
			</div>
			<div
				style="margin-top:12px;padding:10px 12px;border-radius:14px;background:#FFF6DF;display:flex;gap:10px;align-items:center;"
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
					{#if warning}
						<b style="font-weight:600;">{warning.title}:</b> {warning.description}
					{:else if weather?.available}
						Hiện không có cảnh báo thời tiết.
					{:else}
						{weather?.summary ?? (weatherError || 'Đang tải thời tiết…')}
					{/if}
				</span>
			</div>
		</section>

		<section
			style="margin:16px 20px 0;padding:16px;background:#FFFFFF;border-radius:22px;box-shadow:0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07);"
		>
			<div style="display:flex;justify-content:space-between;align-items:center;">
				<h2 style="margin:0;font-size:19px;line-height:normal;font-weight:600;">Quét sâu bệnh</h2>
				<button
					type="button"
					class="ng-btn"
					onclick={() => void goto('/history')}
					style="min-height:40px;display:flex;align-items:center;gap:4px;font-size:14px;color:#5F6F66;"
				>
					<svg
						aria-hidden="true"
						width="16"
						height="16"
						viewBox="0 0 24 24"
						fill="none"
						stroke="#5F6F66"
						stroke-width="1.85"
						stroke-linecap="round"
						stroke-linejoin="round"
					>
						<path d="M3 12a9 9 0 1 0 3-6.7L3 8 M3 3v5h5 M12 7v5l3 2" />
					</svg>
					Lịch sử
				</button>
			</div>
			<section
				aria-label="Lĩnh vực quét: Trồng trọt, Chăn nuôi, Thuỷ sản"
				style="margin-top:8px;border-radius:18px;overflow:hidden;"
			>
				<div
					class="ng-home-track"
					style="width:300%;display:flex;animation-delay:-{fieldIndex * 3}s;"
				>
					{#each slides as slide, index (slide.field)}
						<div style="flex:0 0 33.3333%;display:flex;flex-direction:column;">
							<div
								style="position:relative;height:180px;border-radius:18px;overflow:hidden;background:#DDEBD3;"
							>
								<img
									src={slide.photo}
									alt={slide.alt}
									style="width:100%;height:100%;object-fit:cover;display:block;"
								/>
								<div
									style="position:absolute;inset:22px 28px;border-radius:12px;box-shadow:0 0 0 999px rgba(16,38,26,0.18);"
								></div>
								<svg
									aria-hidden="true"
									width="100%"
									height="100%"
									viewBox="0 0 280 180"
									preserveAspectRatio="none"
									style="position:absolute;inset:0;"
								>
									<g
										vector-effect="non-scaling-stroke"
										fill="none"
										stroke="#FFFFFF"
										stroke-width="3"
										stroke-linecap="round"
									>
										<path d="M28 44 V32 a10 10 0 0 1 10 -10 H54" />
										<path d="M226 22 H242 a10 10 0 0 1 10 10 V44" />
										<path d="M28 136 V148 a10 10 0 0 0 10 10 H54" />
										<path d="M226 158 H242 a10 10 0 0 0 10 -10 V136" />
									</g>
								</svg>
								<span
									style="position:absolute;left:50%;bottom:12px;transform:translateX(-50%);height:28px;padding:0 12px;border-radius:999px;background:rgba(255,255,255,0.94);color:#10261A;font-size:13px;line-height:normal;font-weight:500;display:flex;align-items:center;gap:6px;white-space:nowrap;"
								>
									<span
										style="width:8px;height:8px;border-radius:999px;background:#2E9E47;flex-shrink:0;"
									></span>
									{slide.hint}
								</span>
							</div>
						</div>
					{/each}
				</div>
			</section>
			<div
				aria-hidden="true"
				style="margin-top:10px;display:flex;justify-content:center;gap:6px;"
			>
				{#each slides as slide, index (slide.field)}
					<span
						class="ng-home-dot"
						style="width:8px;height:8px;border-radius:999px;background:#CFD9D2;animation-delay:{((index - fieldIndex + slides.length) % slides.length) * 3}s;"
					></span>
				{/each}
			</div>
			<div style="margin-top:12px;display:flex;justify-content:center;">
				<button
					type="button"
					class="ng-btn"
					onclick={() => void goto(`/capture?field=${field}`)}
					style="height:54px;border-radius:999px;background:#1E8B3C;color:#FFFFFF;font-weight:500;box-shadow:0 4px 12px rgba(30,139,60,0.28);font-size:17px;display:flex;align-items:center;justify-content:center;gap:8px;box-sizing:border-box;padding:0 34px;"
				>
					<svg
						aria-hidden="true"
						width="20"
						height="20"
						viewBox="0 0 24 24"
						fill="none"
						stroke="#FFFFFF"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
					>
						<path
							d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z M12 10a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"
						/>
					</svg>
					Chụp ảnh
				</button>
			</div>
		</section>

		<section
			style="margin:16px 20px 0;padding:16px 16px 6px;background:#FFFFFF;border-radius:22px;box-shadow:0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07);"
		>
			<div style="display:flex;justify-content:space-between;align-items:center;">
				<h2 style="margin:0;font-size:19px;line-height:normal;font-weight:600;">Lịch chăm sóc</h2>
				<button
					type="button"
					class="ng-btn"
					onclick={() => void goto('/farm')}
					style="min-height:40px;display:flex;align-items:center;gap:2px;font-size:14px;color:#5F6F66;"
				>
					Tất cả
					<svg
						aria-hidden="true"
						width="16"
						height="16"
						viewBox="0 0 24 24"
						fill="none"
						stroke="#5F6F66"
						stroke-width="1.85"
						stroke-linecap="round"
						stroke-linejoin="round"
					>
						<path d="M9 18l6-6-6-6" />
					</svg>
				</button>
			</div>
			{#each careGroups as group (group.key)}
			<h3
				style="margin:8px 0 0;font-size:14px;line-height:20px;font-weight:600;color:{group.key === 'overdue'
					? '#B3261E'
					: '#5F6F66'};"
			>
				{group.title}
			</h3>
			{#each group.tasks as task, index (task.id)}
				<button
					type="button"
					class="ng-btn"
					aria-label="{task.title} - {careSubtitle(task)}"
					onclick={() => void goto(`/farm?taskId=${encodeURIComponent(task.id)}`)}
					style="width:100%;display:flex;align-items:center;gap:12px;min-height:62px;border-bottom:{index ===
					group.tasks.length - 1
						? '0'
						: '1px solid #EEF3EF'};text-align:left;box-sizing:border-box;"
				>
					<span
						style="width:40px;height:40px;border-radius:12px;background:#FFFFFF;box-shadow:inset 0 0 0 1.5px #D6EEDC;display:flex;align-items:center;justify-content:center;flex-shrink:0;"
					>
						<svg
							aria-hidden="true"
							width="20"
							height="20"
							viewBox="0 0 24 24"
							fill="none"
							stroke="#1B7A34"
							stroke-width="1.8"
							stroke-linecap="round"
							stroke-linejoin="round"
						>
							<path d={careIconPath(task.action)} />
						</svg>
					</span>
					<span style="flex:1;min-width:0;display:flex;flex-direction:column;">
						<b style="font-size:16px;line-height:22px;font-weight:500;">{task.title}</b>
						<span style="font-size:13px;line-height:normal;color:#5F6F66;">{careSubtitle(task)}</span>
					</span>
				</button>
			{/each}
			{:else}
				<p style="margin:4px 0 10px;font-size:13px;line-height:normal;color:#5F6F66;">
					Chưa có việc chăm sóc hôm nay và ngày mai.
				</p>
			{/each}
		</section>
	</main>

	<PrimaryBottomNav active="home" />
</div>
