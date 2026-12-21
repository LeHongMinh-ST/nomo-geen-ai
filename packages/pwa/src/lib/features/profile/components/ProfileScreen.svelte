<script lang="ts">
	import { onMount } from 'svelte';
	import { Button, ConfirmDialog, InlineBanner, NgIcon } from '#lib/components';
	import { authState, logout, refreshHousehold } from '#lib/features/auth';
	import { formatCareDate, resolveLocationLabel } from '#lib/features/home';
	import { apiErrorMessage } from '#lib/kernel/api';
	import { goto } from '$app/navigation';
	import { profileRoutes } from '../constants';

	let confirmLogout = $state(false);
	let loggingOut = $state(false);
	let logoutError = $state('');
	let refreshing = $state(false);

	const household = $derived(authState.session?.household);
	const userName = $derived(household?.displayName?.trim() || 'Người dùng NomoGreen');
	const avatarInitial = $derived(userName.charAt(0).toUpperCase() || 'N');
	const locationLabel = $derived(
		household
			? resolveLocationLabel(household.provinceCode, household.communeCode)
			: 'Chưa cập nhật địa bàn',
	);
	const todayLabel = $derived(formatCareDate(new Date().toISOString().slice(0, 10)));
	const roleLabel = $derived(
		authState.session?.account.role === 'ADMIN'
			? 'Quản trị viên'
			: authState.session?.account.role === 'EDITOR'
				? 'Biên tập viên'
				: 'Chủ hộ',
	);

	onMount(() => {
		void refreshHousehold().catch(() => {});
	});

	async function handleLogout(): Promise<void> {
		if (loggingOut) return;
		loggingOut = true;
		logoutError = '';
		try {
			await logout();
			confirmLogout = false;
			await goto(profileRoutes.login, { replaceState: true });
		} catch (error) {
			logoutError = apiErrorMessage(error);
		} finally {
			loggingOut = false;
		}
	}

	async function refresh(): Promise<void> {
		refreshing = true;
		try {
			await refreshHousehold();
		} catch {
			// Keep cached session visible; the next online refresh will retry.
		} finally {
			refreshing = false;
		}
	}
</script>

<svelte:head>
	<title>Tài khoản — NomoGreen AI</title>
	<meta name="description" content="Tài khoản, cài đặt và hỗ trợ NomoGreen." />
</svelte:head>

<div class="app-frame flex min-h-dvh flex-col bg-surface-board">
	<main class="flex flex-1 flex-col gap-4 px-4 pt-5 pb-28">
		<section class="flex items-center gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4">
			<span
				class="flex size-16 shrink-0 items-center justify-center rounded-pill bg-mint-100 text-22 font-semibold text-green-700"
				aria-hidden="true">{avatarInitial}</span
			>
			<div class="flex min-w-0 flex-1 flex-col gap-0.5">
				<h1 class="m-0 truncate text-20 font-semibold text-ink">{userName}</h1>
				<p class="m-0 type-caption text-ink-2">{roleLabel} · {locationLabel}</p>
				<p class="m-0 type-caption text-ink-2">Hôm nay {todayLabel}</p>
			</div>
			<button
				type="button"
				class="flex size-11 shrink-0 items-center justify-center rounded-pill bg-mint-50 text-green-700"
				aria-label="Sửa thông tin cá nhân"
				onclick={() => void goto(profileRoutes.info)}
			>
				<NgIcon name="edit" size={19} stroke="#3F7D3A" />
			</button>
		</section>

		<section class="flex flex-col gap-2 rounded-card border-[1.5px] border-card-border bg-white p-3">
			<h2 class="m-0 px-1 type-card-title text-ink">Tài khoản của tôi</h2>
			<button
				type="button"
				class="flex min-h-14 w-full items-center gap-3 rounded-block bg-mint-50 px-3 py-2.5 text-left"
				onclick={() => void goto(profileRoutes.farm)}
			>
				<span class="flex size-10 shrink-0 items-center justify-center rounded-pill bg-white text-green-700">
					<NgIcon name="folder" size={20} stroke="#3F7D3A" />
				</span>
				<span class="flex min-w-0 flex-1 flex-col">
					<span class="text-15 font-semibold text-ink">Hồ sơ sản xuất</span>
					<span class="type-caption text-ink-2">Vườn, vật nuôi, ao cá, kế hoạch và an toàn</span>
				</span>
				<NgIcon name="chevron-right" size={18} stroke="#4A5C47" />
			</button>
			<button
				type="button"
				class="flex min-h-14 w-full items-center gap-3 rounded-block px-3 py-2.5 text-left"
				onclick={() => void goto(profileRoutes.info)}
			>
				<span class="flex size-10 shrink-0 items-center justify-center rounded-pill bg-mint-50 text-green-700">
					<NgIcon name="edit" size={20} stroke="#3F7D3A" />
				</span>
				<span class="flex min-w-0 flex-1 flex-col">
					<span class="text-15 font-semibold text-ink">Thông tin cá nhân</span>
					<span class="type-caption text-ink-2">Họ tên, địa bàn, mục tiêu và nhóm cần chú ý</span>
				</span>
				<NgIcon name="chevron-right" size={18} stroke="#4A5C47" />
			</button>
		</section>

		<section class="flex flex-col gap-2 rounded-card border-[1.5px] border-card-border bg-white p-3">
			<h2 class="m-0 px-1 type-card-title text-ink">Cài đặt & hỗ trợ</h2>
			<button
				type="button"
				class="flex min-h-14 w-full items-center gap-3 rounded-block px-3 py-2.5 text-left"
				onclick={() => void goto(profileRoutes.settings)}
			>
				<span class="flex size-10 shrink-0 items-center justify-center rounded-pill bg-mint-50 text-green-700">
					<NgIcon name="flask" size={20} stroke="#3F7D3A" />
				</span>
				<span class="flex min-w-0 flex-1 flex-col">
					<span class="text-15 font-semibold text-ink">Cài đặt</span>
					<span class="type-caption text-ink-2">Chữ to, giọng nói, nhắc lịch và giờ yên lặng</span>
				</span>
				<NgIcon name="chevron-right" size={18} stroke="#4A5C47" />
			</button>
			<button
				type="button"
				class="flex min-h-14 w-full items-center gap-3 rounded-block px-3 py-2.5 text-left"
				onclick={() => void goto(profileRoutes.support)}
			>
				<span class="flex size-10 shrink-0 items-center justify-center rounded-pill bg-mint-50 text-green-700">
					<NgIcon name="sparkle" size={20} stroke="#3F7D3A" />
				</span>
				<span class="flex min-w-0 flex-1 flex-col">
					<span class="text-15 font-semibold text-ink">Hỗ trợ</span>
					<span class="type-caption text-ink-2">Liên hệ NomoGreen</span>
				</span>
				<NgIcon name="chevron-right" size={18} stroke="#4A5C47" />
			</button>
			<button
				type="button"
				class="flex min-h-14 w-full items-center gap-3 rounded-block px-3 py-2.5 text-left"
				disabled={refreshing}
				onclick={() => void refresh()}
			>
				<span class="flex size-10 shrink-0 items-center justify-center rounded-pill bg-mint-50 text-green-700">
					<NgIcon name="clock" size={20} stroke="#3F7D3A" />
				</span>
				<span class="flex min-w-0 flex-1 flex-col">
					<span class="text-15 font-semibold text-ink">{refreshing ? 'Đang đồng bộ…' : 'Đồng bộ hồ sơ'}</span>
					<span class="type-caption text-ink-2">Tải lại thông tin tài khoản từ máy chủ</span>
				</span>
			</button>
		</section>

		{#if logoutError}
			<InlineBanner tone="danger" description={logoutError} />
		{/if}
		<Button variant="danger" size="l" full onclick={() => (confirmLogout = true)}>
			Đăng xuất
		</Button>
	</main>

	<ConfirmDialog
		bind:open={confirmLogout}
		title="Đăng xuất?"
		description="Bạn sẽ cần đăng nhập lại để tiếp tục dùng NomoGreen."
		confirmLabel="Đăng xuất"
		cancelLabel="Ở lại"
		icon="dang-xuat"
		onConfirm={() => void handleLogout()}
	/>
</div>
