<script lang="ts">
	import {
		BottomNav,
		ConfirmDialog,
		HeaderLandscape,
		Icon,
		type NavValue,
		Toast,
	} from '#lib/components';
	import { AssistantSheet } from '#lib/features/assistant';
	import { authState, logout as logoutSession } from '#lib/features/auth';
	import { navigatePrimaryPage } from '#lib/kernel/navigation/app-navigation';
	import { goto } from '$app/navigation';
	import { asset, resolve } from '$app/paths';
	import { profileCopy, profileRoutes } from '../constants';
	import ProfileMenuRow from './profile-menu-row.svelte';

	let assistantOpen = $state(false);
	let logoutOpen = $state(false);
	let toastOpen = $state(false);
	let toastMessage = $state('');

	const userName = $derived(authState.session?.household.displayName ?? '');
	const avatarInitial = $derived(userName.trim().charAt(0).toUpperCase() || '');

	function notify(message: string): void {
		toastMessage = message;
		toastOpen = true;
	}

	function handleNavigate(value: NavValue): void {
		if (value === 'trang-chu') {
			navigatePrimaryPage(resolve(profileRoutes.home));
			return;
		}
		if (value === 'chuyen-gia') {
			navigatePrimaryPage(resolve(profileRoutes.expert));
			return;
		}
		if (value === 'ai') {
			assistantOpen = true;
			return;
		}
		if (value === 'cong-dong') {
			navigatePrimaryPage(resolve(profileRoutes.community));
			return;
		}
		window.scrollTo({ top: 0 });
	}

	async function logout(): Promise<void> {
		logoutOpen = false;
		await logoutSession();
		await goto(resolve(profileRoutes.login), { replaceState: true });
	}

	function voiceHref(question = ''): string {
		const base = resolve(profileRoutes.voice);
		return question ? `${base}?q=${encodeURIComponent(question)}` : base;
	}
</script>

<svelte:head>
	<title>{profileCopy.metaTitle}</title>
	<meta name="description" content={profileCopy.metaDescription} />
</svelte:head>

<div class="app-frame flex min-h-dvh flex-col bg-surface-board">
	<main class="flex-1 pb-nav-safe">
		<header class="relative h-[228px]">
			<HeaderLandscape class="absolute top-0 left-0 h-[200px] w-full" />
			<div class="safe-top-row pointer-events-none absolute right-0 left-0 flex flex-col items-center px-5 text-center">
				<img
					src={asset('logo-nomogreen-wordmark.webp')}
					alt={profileCopy.logoAlt}
					width="167"
					height="30"
					class="block h-[30px] w-[167px]"
				/>
				<p class="m-0 mt-1 text-13 leading-[18px] font-medium text-ink-2">
					{profileCopy.tagline}
				</p>
			</div>
			<div class="absolute right-4 bottom-0 left-4">
				<a
					href={profileRoutes.info}
					class="flex min-h-[84px] items-center gap-3 rounded-[22px] border border-card-border-soft bg-white px-4 py-3 shadow-lift-1 transition-transform active:scale-[0.99]"
				>
					<span
						class="flex size-12 shrink-0 items-center justify-center rounded-pill bg-mint-50 text-22 font-semibold text-green-700"
						aria-hidden="true">{avatarInitial}</span
					>
					<span class="flex min-w-0 flex-1 flex-col">
						<h1 class="m-0 truncate text-18 leading-6 font-semibold text-ink">
							{userName}
						</h1>
						<span class="mt-0.5 text-13 leading-[18px] text-ink-2">
							{profileCopy.summaryHint}
						</span>
					</span>
					<Icon name="chevron-right" size={20} strokeWidth={1.75} class="shrink-0 text-ink-2" />
				</a>
			</div>
		</header>

		<div class="flex flex-col gap-3.5 px-4 pt-3">
			<section
				class="rounded-[22px] border border-card-border-soft bg-white px-3 pt-3 pb-2 shadow-lift-1"
			>
				<h2 class="m-0 px-2 pb-1 text-13 leading-[18px] font-medium text-ink-2">
					{profileCopy.managementSection}
				</h2>
				<div class="flex flex-col">
					<ProfileMenuRow
						icon="nha-vuon"
						label={profileCopy.menu.garden}
						onclick={() => notify(profileCopy.toasts.gardenPending)}
					/>
					<ProfileMenuRow
						icon="tien-ich"
						label={profileCopy.menu.utilities}
						onclick={() => notify(profileCopy.toasts.utilitiesPending)}
					/>
					<ProfileMenuRow
						icon="history"
						label={profileCopy.menu.history}
						onclick={() => notify(profileCopy.toasts.historyPending)}
					/>
					<ProfileMenuRow
						icon="nhat-ky"
						label={profileCopy.menu.diary}
						onclick={() => notify(profileCopy.toasts.diaryPending)}
					/>
				</div>
			</section>

			<section
				class="rounded-[22px] border border-card-border-soft bg-white px-3 pt-3 pb-2 shadow-lift-1"
			>
				<h2 class="m-0 px-2 pb-1 text-13 leading-[18px] font-medium text-ink-2">
					{profileCopy.supportSection}
				</h2>
				<div class="flex flex-col">
					<ProfileMenuRow
						icon="cai-dat"
						label={profileCopy.menu.settings}
						href={profileRoutes.settings}
					/>
					<ProfileMenuRow
						icon="chuyen-gia"
						label={profileCopy.menu.support}
						href={profileRoutes.support}
					/>
				</div>
			</section>

			<section
				class="rounded-[22px] border border-card-border-soft bg-white px-3 py-2 shadow-lift-1"
			>
				<ProfileMenuRow
					icon="dang-xuat"
					label={profileCopy.menu.logout}
					tone="danger"
					onclick={() => (logoutOpen = true)}
				/>
			</section>
		</div>
	</main>

	<BottomNav fixed active="ca-nhan" onNavigate={handleNavigate} />

	<ConfirmDialog
		bind:open={logoutOpen}
		title={profileCopy.logout.title}
		description={profileCopy.logout.description}
		confirmLabel={profileCopy.logout.confirmLabel}
		cancelLabel={profileCopy.logout.cancelLabel}
		icon="dang-xuat"
		onConfirm={() => void logout()}
	/>

	<AssistantSheet
		bind:open={assistantOpen}
		onAsk={() => void goto(voiceHref())}
		onDiagnose={() => notify(profileCopy.toasts.cameraPending)}
		onRecent={(question) => void goto(voiceHref(question))}
		onHistory={() => notify(profileCopy.toasts.historyPending)}
	/>

	<Toast
		bind:open={toastOpen}
		message={toastMessage}
		class="bottom-[calc(136px+env(safe-area-inset-bottom,0px))]"
	/>
</div>
