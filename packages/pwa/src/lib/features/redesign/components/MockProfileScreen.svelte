<script lang="ts">
	import { onMount } from 'svelte';
	import { authState, logout, refreshHousehold } from '#lib/features/auth';
	import { formatCareDate, resolveLocationLabel } from '#lib/features/home';
	import {
		api,
		apiErrorMessage,
		type CareTaskApiItem,
		type FarmProfileResponse,
		type FarmProfileSite,
	} from '#lib/kernel/api';
	import { goto } from '$app/navigation';
	import MockBottomNav from './MockBottomNav.svelte';
	import NgIcon from './NgIcon.svelte';

	let selectedGarden = $state(0);
	let profile = $state<FarmProfileResponse | null>(null);
	let careTasks = $state<CareTaskApiItem[]>([]);
	let loading = $state(true);
	let loadError = $state('');

	const household = $derived(authState.session?.household);
	const userName = $derived(household?.displayName?.trim() || 'Người dùng NomoGreen');
	const avatarInitial = $derived(userName.charAt(0).toUpperCase() || 'N');
	const locationLabel = $derived(
		household
			? resolveLocationLabel(household.provinceCode, household.communeCode)
			: 'Chưa cập nhật địa bàn',
	);
	const sites = $derived<FarmProfileSite[]>(profile?.sites ?? []);
	const selectedSite = $derived<FarmProfileSite | null>(
		sites.length > 0 ? (sites[Math.min(selectedGarden, sites.length - 1)] ?? null) : null,
	);
	const selectedUnits = $derived(selectedSite?.units ?? []);
	const soilLabel = $derived(profile?.farm?.soilType?.trim() || 'Chưa cập nhật');
	const growingLabel = $derived(
		selectedUnits.map((unit) => unit.speciesLabel).join(', ') || 'Chưa có đơn vị canh tác',
	);
	const farmAreaLabel = $derived(
		profile?.farm?.areaM2 ? `${profile.farm.areaM2} m²` : 'Chưa cập nhật',
	);
	const visibleCareTasks = $derived(careTasks.slice(0, 3));

	function siteLabel(site: FarmProfileSite): string {
		return site.areaM2 ? `${site.name} · ${site.areaM2} m²` : site.name;
	}

	function unitStatusLabel(status: string): string {
		if (status === 'ACTIVE') return 'Đang chạy';
		if (status === 'HARVESTED') return 'Đã thu hoạch';
		if (status === 'CLOSED') return 'Đã đóng';
		return 'Nháp';
	}

	function taskDetail(task: CareTaskApiItem): string {
		const date = formatCareDate(task.dueDate ?? '');
		const time = task.dueTime?.trim();
		return [date, time, task.instructions?.trim()].filter(Boolean).join(' · ');
	}

	onMount(() => {
		void refreshHousehold().catch(() => {});
		void Promise.all([api.getFarmProfile(), api.getCareToday()])
			.then(([farmProfile, care]) => {
				profile = farmProfile;
				careTasks = [...care.overdue, ...care.today, ...care.tomorrow];
				if (selectedGarden >= farmProfile.sites.length) selectedGarden = 0;
			})
			.catch((cause) => {
				loadError = apiErrorMessage(cause);
			})
			.finally(() => {
				loading = false;
			});
	});

	async function handleLogout(): Promise<void> {
		await logout();
		await goto('/login', { replaceState: true });
	}
</script>

<svelte:head>
	<title>NomoGreen AI - Hồ sơ vườn</title>
</svelte:head>

<div class="ng-frame ng-frame--tall">
	<svg
		width="100%"
		height="150"
		viewBox="0 0 390 150"
		preserveAspectRatio="xMidYMid slice"
		aria-hidden="true"
		style="position:absolute;left:0;top:0;"
	>
		<defs>
			<linearGradient id="ng-profile-cv" x1="0" y1="0" x2="0" y2="1">
				<stop offset="0" stop-color="#2A5E27" />
				<stop offset="1" stop-color="#3F7D3A" />
			</linearGradient>
		</defs>
		<rect width="390" height="150" fill="url(#ng-profile-cv)" />
		<circle cx="330" cy="40" r="46" fill="#F5B82E" opacity="0.18" />
		<circle cx="330" cy="40" r="28" fill="#F5B82E" opacity="0.9" />
		<path d="M0 118 Q100 96 200 114 T390 110 L390 150 L0 150 Z" fill="#4E9446" opacity="0.85" />
		<path d="M0 134 Q120 116 230 132 T390 128 L390 150 L0 150 Z" fill="#5FA553" />
	</svg>
	<button
		type="button"
		class="ng-btn"
		aria-label="Sửa thông tin cá nhân"
		onclick={() => void goto('/profile/info')}
		style="position:absolute;right:16px;top:56px;width:36px;height:36px;border-radius:50%;background:rgba(255,255,255,0.9);display:flex;align-items:center;justify-content:center;"
	>
		<NgIcon name="edit" size={18} stroke="#33432F" />
	</button>

	<div
		style="position:absolute;left:20px;top:100px;width:76px;height:76px;border-radius:50%;background:rgb(255,255,255);padding:3px;box-sizing:border-box;box-shadow:rgba(0,0,0,0.12) 0 4px 12px;"
	>
		<div
			style="width:70px;height:70px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:rgb(238,247,232);color:rgb(63,125,58);font-size:28px;font-weight:600;"
			aria-hidden="true">{avatarInitial}</div
		>
	</div>
	<div style="position:absolute;left:108px;top:100px;text-shadow:rgba(31,42,31,0.25) 0 1px 2px;">
		<div style="font-size:24px;font-weight:600;line-height:32px;color:rgb(255,255,255);">
			{userName}
		</div>
		<div style="margin-top:3px;font-size:13px;line-height:18px;color:rgba(255,255,255,0.94);">
			Chủ vườn · {locationLabel}
		</div>
	</div>

	<div style="position:absolute;inset:190px 0 84px;overflow:hidden;">
		{#if loadError}
			<div
				style="margin:10px 16px 0;box-sizing:border-box;border-radius:16px;background:rgb(255,244,241);padding:10px 12px;font-size:13px;line-height:1.45;color:rgb(180,35,24);"
			>
				{loadError}
			</div>
		{/if}
		<section class="ng-pcard">
			<div class="ng-phead">
				<div>
					<div class="ng-pnum">1</div>
					<div class="ng-pttl">Khu vườn của bạn</div>
				</div>
			</div>
			{#if sites.length > 0}
				<div style="margin-top:10px;display:flex;gap:8px;overflow-x:auto;">
					{#each sites as site, index (site.id)}
						<button
							type="button"
							class="ng-btn"
							onclick={() => (selectedGarden = index)}
							style="height:30px;box-sizing:border-box;padding:0 12px;border-radius:15px;font-size:15px;font-weight:500;display:flex;align-items:center;white-space:nowrap;{selectedGarden ===
							index
								? 'background:rgb(63,125,58);color:rgb(255,255,255);'
								: 'background:rgb(238,247,232);color:rgb(63,125,58);'}"
						>
							{siteLabel(site)}
						</button>
					{/each}
				</div>
			{:else}
				<div class="ng-pscope" style="margin-top:10px;">
					{loading ? 'Đang tải hồ sơ vườn…' : 'Chưa có khu vườn nào'}
				</div>
			{/if}
			<div class="ng-pkv">
				<div class="ng-pk">Vị trí</div>
				<div class="ng-pv">{selectedSite ? `${selectedSite.name} · ${locationLabel}` : 'Chưa cập nhật'}</div>
			</div>
			<div class="ng-pkv">
				<div class="ng-pk">Loại đất</div>
				<div class="ng-pv">{soilLabel}</div>
			</div>
			<div class="ng-pkv">
				<div class="ng-pk">Đang trồng</div>
				<div class="ng-pv">{growingLabel}</div>
			</div>
		</section>

		<section class="ng-pcard">
			<div class="ng-phead">
				<div>
					<div class="ng-pnum">2</div>
					<div class="ng-pttl">Kế hoạch sản xuất</div>
				</div>
			</div>
			{#if selectedUnits.length > 0}
				{#each selectedUnits.slice(0, 4) as unit (unit.id)}
					<div class="ng-pkv">
						<div class="ng-pk">{unit.speciesLabel}{unit.variety ? ` · ${unit.variety}` : ''}</div>
						<span
							class="ng-ptag"
							style="background:rgb(238,247,232);color:rgb(63,125,58);"
							>{unitStatusLabel(unit.status)}</span
						>
					</div>
				{/each}
				<div class="ng-pscope">
					Đang xem: <b style="color:rgb(31,42,31);">{selectedSite?.name ?? 'Chưa chọn'}</b>
				</div>
			{:else}
				<div class="ng-pscope">Chưa có đơn vị sản xuất nào.</div>
			{/if}
		</section>

		<section class="ng-pcard">
			<div class="ng-phead">
				<div>
					<div class="ng-pnum">3</div>
					<div class="ng-pttl">Lịch nhắc chăm sóc</div>
				</div>
				<button
					type="button"
					class="ng-btn ng-pedit"
					onclick={() => void goto('/profile/settings')}
				>
					<NgIcon name="mic" size={14} stroke="#3F7D3A" strokeWidth={2.2} />
					Sửa
				</button>
			</div>
			{#if visibleCareTasks.length > 0}
				{#each visibleCareTasks as task (task.id)}
					<div class="ng-pitem">
						<span class="ng-pic"><NgIcon name="sprout" size={15} stroke="#3F7D3A" /></span>
						<div style="flex:1;">
							<div class="ng-pt">{task.title}</div>
							<div class="ng-pd">{taskDetail(task) || 'Hôm nay'}</div>
						</div>
					</div>
				{/each}
				<div class="ng-pscope">
					Tổng: <b style="color:rgb(31,42,31);">{careTasks.length} việc chăm sóc</b>
				</div>
			{:else}
				<div class="ng-pscope">
					{loading ? 'Đang tải lịch chăm sóc…' : 'Hôm nay chưa có lịch nhắc chăm sóc.'}
				</div>
			{/if}
		</section>

		<section class="ng-pcard">
			<div class="ng-phead">
				<div>
					<div class="ng-pnum">4</div>
					<div class="ng-pttl">Diện tích & quy mô</div>
				</div>
			</div>
			<div class="ng-pkv">
				<div class="ng-pk">Diện tích vườn</div>
				<div class="ng-pv" style="color:rgb(63,125,58);font-size:17px;">{farmAreaLabel}</div>
			</div>
			<div class="ng-pkv">
				<div class="ng-pk">Khu vực / đơn vị</div>
				<div class="ng-pv">{sites.length} khu vực · {sites.reduce((total, site) => total + site.units.length, 0)} đơn vị</div>
			</div>
			<div class="ng-pscope">
				Đang xem: <b style="color:rgb(31,42,31);">{selectedSite?.name ?? 'Chưa chọn'}</b>
			</div>
		</section>

		<section class="ng-pcard">
			<div class="ng-phead">
				<div>
					<div class="ng-pnum">5</div>
					<div class="ng-pttl">Cài đặt & hỗ trợ</div>
				</div>
			</div>
			<button
				type="button"
				class="ng-btn ng-pitem"
				onclick={() => void goto('/profile/settings')}
				style="width:100%;border:0;background:transparent;text-align:left;"
			>
				<span class="ng-pic"><NgIcon name="flask" size={15} stroke="#3F7D3A" /></span>
				<div style="flex:1;">
					<div class="ng-pt">Cài đặt</div>
					<div class="ng-pd">Chữ to, giọng nói, thông báo</div>
				</div>
			</button>
			<button
				type="button"
				class="ng-btn ng-pitem"
				onclick={() => void goto('/profile/support')}
				style="width:100%;border:0;background:transparent;text-align:left;"
			>
				<span class="ng-pic"><NgIcon name="sparkle" size={15} stroke="#3F7D3A" /></span>
				<div style="flex:1;">
					<div class="ng-pt">Hỗ trợ</div>
					<div class="ng-pd">Liên hệ NomoGreen</div>
				</div>
			</button>
			<button
				type="button"
				class="ng-btn ng-pitem"
				onclick={() => void handleLogout()}
				style="width:100%;border:0;background:transparent;text-align:left;"
			>
				<span class="ng-pic"><NgIcon name="x" size={15} stroke="#B42318" /></span>
				<div style="flex:1;">
					<div class="ng-pt" style="color:rgb(180,35,24);">Đăng xuất</div>
					<div class="ng-pd">Thoát khỏi tài khoản hiện tại</div>
				</div>
			</button>
		</section>
	</div>

	<MockBottomNav active="profile" />
</div>
