<script lang="ts">
	import { SectionHeader } from '#lib/components';
	import {
		MorningDigestCard,
		NotificationCenter,
		NotificationPermissionPrompt,
		type NotificationTabOption,
		QuietHoursSetting,
	} from '#lib/features/notifications';
	import { OnboardingCarousel, OnboardingCompleteCard } from '#lib/features/onboarding';
	import {
		type HouseholdMember,
		HouseholdMemberList,
		MemberForm,
		NotificationSettings,
		PrivacyDataSection,
		ProfileHeader,
		TextScaleSetting,
	} from '#lib/features/profile';
	import {
		ContextBanner,
		InstallAppCard,
		InstallAppSheet,
		OfflineBanner,
		SyncQueueSheet,
		UpdateAvailableBanner,
		VoiceMicFab,
	} from '#lib/features/pwa';
	import PwaDemoComponent from './pwa-demo.svelte';
	import {
		completeSummarySample,
		completeTasksSample,
		sampleDigestItems,
		sampleMembers,
		sampleNotifications,
		samplePreferences,
		sampleSyncQueue,
	} from './pwa-samples';

	let notificationTab = $state('all');
	let memberSheetOpen = $state(false);
	let editingMember = $state<HouseholdMember | null>(null);
	let queueOpen = $state(false);
	let installSheetOpen = $state(false);
	let preferences = $state({ ...samplePreferences });
	let quietEnabled = $state(true);
	let quietStart = $state('22:00');
	let quietEnd = $state('06:00');
	let largeText = $state(false);
	let carouselIndex = $state(0);
	let notice = $state('');

	const notificationTabs: NotificationTabOption[] = [
		{ value: 'all', label: 'Mới nhất', count: 2 },
		{ value: 'weather', label: 'Thời tiết', count: 1 },
		{ value: 'qa', label: 'Hỏi đáp', count: 0 },
		{ value: 'reminder', label: 'Nhắc việc', count: 1 },
	];

	const visibleNotifications = $derived(
		notificationTab === 'all'
			? sampleNotifications
			: sampleNotifications.filter((item) => item.category === notificationTab),
	);

	function openMember(member: HouseholdMember | null) {
		editingMember = member;
		memberSheetOpen = true;
	}
</script>

<section class="flex flex-col gap-4" aria-label="Onboarding, hồ sơ, thông báo &amp; PWA/offline">
	<SectionHeader title="Onboarding, hồ sơ, thông báo &amp; PWA/offline" />
	<p class="m-0 type-caption text-ink-2">
		Component nhóm 6: onboarding 5 bước (Tỉnh/Xã + GPS làm tròn, không Quận/Huyện), hồ sơ hộ,
		thông báo, PWA/offline. Dữ liệu minh họa, không ghi thật.
	</p>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-surface-tint p-4">
		<PwaDemoComponent />
	</div>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">OnboardingCarousel</h3>
		<div class="overflow-hidden rounded-card border border-card-border">
			<OnboardingCarousel
				bind:current={carouselIndex}
				onfinish={() => (notice = 'Đã hoàn tất carousel mẫu.')}
				onskip={() => (notice = 'Đã bỏ qua carousel mẫu.')}
			/>
		</div>
		{#if notice}
			<p class="m-0 type-caption text-green-700" role="status">{notice}</p>
		{/if}
	</div>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">OnboardingCompleteCard · mẫu tĩnh</h3>
		<OnboardingCompleteCard
			farmName="Vườn nhà cô Lan"
			locationLabel="Xã Uy Nỗ, Hà Nội"
			regionLabel="Đồng bằng Bắc Bộ"
			summary={completeSummarySample}
			tasks={completeTasksSample}
			scheduleHref="/home"
			homeHref="/home"
		/>
	</div>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">Hồ sơ hộ &amp; cài đặt</h3>
		<ProfileHeader
			name="Nguyễn Thị Lan"
			locationLabel="Xã Uy Nỗ, Hà Nội"
			phoneMasked="0912 *** 678"
			onEdit={() => openMember(sampleMembers[0])}
		/>
		<HouseholdMemberList
			members={sampleMembers}
			sensitiveLabels={{ children: 'Trẻ nhỏ', elderly: 'Người cao tuổi' }}
			onAdd={() => openMember(null)}
			onEdit={openMember}
			onRemove={() => {}}
		/>
		<NotificationSettings
			value={preferences}
			onchange={(next) => (preferences = next)}
		/>
		<TextScaleSetting bind:largeText />
		<PrivacyDataSection
			onExport={() => (notice = 'Đã chuẩn bị bản xuất dữ liệu mẫu.')}
			onDeleteRequest={() => (notice = 'Đã ghi nhận yêu cầu xóa dữ liệu mẫu.')}
		/>
	</div>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">Thông báo</h3>
		<NotificationPermissionPrompt onEnable={() => (notice = 'Đã xin quyền thông báo mẫu.')} />
		<MorningDigestCard
			items={sampleDigestItems}
			timeLabel="07:00"
			quietHoursRange="22:00–06:00"
			onOpen={() => {}}
			onReadAloud={() => {}}
			onDismiss={() => {}}
			onViewAll={() => {}}
		/>
		<NotificationCenter
			items={visibleNotifications}
			tabs={notificationTabs}
			bind:activeTab={notificationTab}
			onOpen={() => {}}
			onMarkRead={() => {}}
			onMarkAllRead={() => {}}
			onClear={() => {}}
		/>
		<NotificationCenter items={sampleNotifications} loading />
		<NotificationCenter items={sampleNotifications} error="Mất kết nối mẫu" offline />
		<QuietHoursSetting
			bind:enabled={quietEnabled}
			bind:start={quietStart}
			bind:end={quietEnd}
		/>
		<NotificationPermissionPrompt state="granted" />
		<NotificationPermissionPrompt state="denied" onEnable={() => {}} />
	</div>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">PWA, offline &amp; ngữ cảnh</h3>
		<div class="flex items-center gap-3">
			<VoiceMicFab size="lg" onclick={() => {}} />
			<p class="m-0 type-body text-ink-2">VoiceMicFab dùng lại từ feature capture.</p>
		</div>
		<OfflineBanner
			offline
			pendingCount={2}
			lastSyncedLabel="07:00"
			onRetry={() => {}}
			onOpenQueue={() => (queueOpen = true)}
		/>
		<OfflineBanner pendingCount={1} onOpenQueue={() => (queueOpen = true)} />
		<InstallAppCard
			canInstall
			onInstall={() => (notice = 'Đã mở hộp thoại cài đặt mẫu.')}
			onOpenSheet={() => (installSheetOpen = true)}
		/>
		<InstallAppCard isIos onOpenSheet={() => (installSheetOpen = true)} />
		<UpdateAvailableBanner
			available
			versionLabel="1.2.0"
			onUpdate={() => (notice = 'Đã yêu cầu cập nhật mẫu.')}
			onDismiss={() => {}}
		/>
		<ContextBanner
			contextName="Vườn nhà cô Lan"
			detail="Đang xem Cải ngọt luống 6"
			onChange={() => {}}
		/>
	</div>

	<MemberForm
		bind:open={memberSheetOpen}
		member={editingMember}
		onsubmit={() => (memberSheetOpen = false)}
		oncancel={() => (memberSheetOpen = false)}
	/>
	<SyncQueueSheet
		bind:open={queueOpen}
		items={sampleSyncQueue}
		onRetry={() => {}}
		onDiscard={() => {}}
		onSyncAll={() => {}}
	/>
	<InstallAppSheet
		bind:open={installSheetOpen}
		isIos
		canInstall
		onInstall={() => {}}
	/>
</section>
