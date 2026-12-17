<script lang="ts">
	import { SectionHeader } from '#lib/components';
	import type { FarmDomain, LogEntry } from '#lib/features/farm';
	import {
		CareTemplateCard,
		CropDetailHeader,
		EggCollectionEntry,
		FarmSummaryCard,
		FeedPlanCard,
		GrowthStageBar,
		HarvestUpcomingList,
		HerdCard,
		LogEntryRow,
		LogTimeline,
		ProductionUnitCard,
		ReminderCard,
		ReminderForm,
		SeasonalityPanel,
		TemplateTimeline,
		TodayTaskList,
		UtilityLibrarySheet,
		UtilityShortcutGrid,
		VaccinationTimeline,
		WeatherAlertBanner,
		WeatherPanel,
		WeatherRescheduleCard,
		WeeklyHealthSummary
	} from '#lib/features/farm';
	import FarmDemo from './farm-demo.svelte';
	import {
		growthStages,
		productionUnitCrop,
		productionUnitHerd,
		productionUnitPond,
		sampleCareTemplate,
		sampleCareTemplatePending,
		sampleCropDetail,
		sampleEggSafeInitial,
		sampleFarm,
		sampleFeedPlan,
		sampleFeedPlanLow,
		sampleHarvestItems,
		sampleHerd,
		sampleLogEntries,
		sampleReminderInitial,
		sampleReminders,
		sampleRescheduleAccepted,
		sampleRescheduleKept,
		sampleRescheduleProposed,
		sampleSeasonality,
		sampleTemplateTasks,
		sampleTodayTasks,
		sampleVaccinationItems,
		sampleWeatherPanel,
		sampleWeeklyHealth,
		utilityGroups,
		utilityShortcuts,
		weatherAlertDanger,
		weatherAlertWarn
	} from './farm-samples';

	const noop = () => {};

	let utilityGroup = $state('all');
	let utilitySheetOpen = $state(false);
	let farmDomain = $state<FarmDomain | 'all'>('all');
	let reminderSaved = $state('');
	let readingAloud = $state(false);
	let selectedSeasonMonth = $state<number | null>(null);
	let feedMessage = $state('');

	const adjustmentSample: LogEntry = {
		id: 'log-adjust',
		kind: 'spray',
		title: 'Bản điều chỉnh · Phun AbaGreen 3.6EC',
		targetName: 'Bắp cải · Luống 6',
		detail: '12 ml/bình · 2 bình',
		occurredAtLabel: '15/12 08:05',
		dateGroupLabel: 'Hôm nay · 15/12',
		source: 'manual',
		adjustsEntryId: 'log-1',
		adjustmentReason: 'Nhập nhầm liều đã pha',
		note: 'Bản ghi gốc vẫn được giữ nguyên.',
		syncState: 'pending',
		authorName: 'Cô Lan'
	};
</script>

<section class="flex flex-col gap-4">
	<SectionHeader title="Trang trại, nhật ký, lịch, thời tiết &amp; chăn nuôi gà" />
	<p class="m-0 type-caption text-ink-2">
		Component nhóm 5 trong <code class="font-mono text-12">features/farm</code>: thẻ trang trại, tiện
		ích, việc hôm nay, sắp thu hoạch, đơn vị sản xuất, nhật ký append/điều chỉnh, nhắc việc, quy
		trình mẫu, thời tiết/thời vụ và sổ đàn gà. Tất cả nhận dữ liệu chuẩn hóa qua props và phát
		callback; không tự gọi API, không tự tính kết luận an toàn, không tự dời lịch.
	</p>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<FarmDemo />
	</div>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">
			FarmSummaryCard · WeatherAlertBanner · UtilityShortcutGrid · UtilityLibrarySheet
		</h3>
		<FarmSummaryCard
			farm={sampleFarm}
			selectedDomain={farmDomain}
			onDomainSelect={(domain) => (farmDomain = domain)}
			onOpen={noop}
		/>
		<FarmSummaryCard unregistered onStartOnboarding={noop} />
		<WeatherAlertBanner alert={weatherAlertWarn} onOpen={noop} dismissible onDismiss={noop} />
		<WeatherAlertBanner alert={weatherAlertDanger} onOpen={noop} />
		<UtilityShortcutGrid
			items={utilityShortcuts}
			groups={utilityGroups}
			bind:activeGroup={utilityGroup}
			onSelect={noop}
			onOpenAll={() => (utilitySheetOpen = true)}
		/>
		<p class="m-0 type-caption text-ink-2">
			Kéo-thả để đổi thứ tự tiện ích thuộc R2 — bản R1 chỉ chọn và mở thư viện theo nhóm.
		</p>
	</div>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">
			TodayTaskList · TaskItem · HarvestUpcomingList · HarvestUpcomingRow
		</h3>
		<TodayTaskList
			tasks={sampleTodayTasks}
			title="Việc hôm nay (bản tĩnh, disabled)"
			onToggleDone={noop}
			onCheckWithAi={noop}
			disabled
		/>
		<HarvestUpcomingList items={sampleHarvestItems} onselect={noop} actionLabel="Xem tất cả" onViewAll={noop} />
	</div>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">
			ProductionUnitCard · CropDetailHeader · GrowthStageBar
		</h3>
		<ProductionUnitCard unit={productionUnitCrop} onOpen={noop} onNextTask={noop} />
		<ProductionUnitCard unit={productionUnitHerd} onOpen={noop} onNextTask={noop} />
		<ProductionUnitCard unit={productionUnitPond} onOpen={noop} onNextTask={noop} />
		<CropDetailHeader crop={sampleCropDetail} onBack={noop} onEdit={noop} onNextTask={noop} />
		<GrowthStageBar stages={growthStages} stageIndex={2} currentLabel="Phát triển lá" />
	</div>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">
			LogEntryRow · LogTimeline · LogFilterBar · LogAdjustmentSheet · QuickLogSheet
		</h3>
		<LogEntryRow entry={sampleLogEntries[0]} />
		<LogEntryRow entry={sampleLogEntries[1]} />
		<LogEntryRow entry={sampleLogEntries[2]} onselect={noop} />
		<LogEntryRow entry={sampleLogEntries[3]} />
		<LogEntryRow entry={adjustmentSample} />
		<LogTimeline
			entries={sampleLogEntries}
			title="Nhật ký nhóm theo ngày"
			onSelect={noop}
			onAdjust={noop}
		/>
		<p class="m-0 type-caption text-ink-2">
			Bấm “Mở ghi nhanh mẫu” ở demo phía trên để thử QuickLogSheet; bấm “Điều chỉnh” trên dòng
			nhật ký để thử LogAdjustmentSheet. Không có hành động xóa cứng.
		</p>
	</div>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">
			ReminderCard · ReminderForm · WeatherRescheduleCard
		</h3>
		{#each sampleReminders as reminder (reminder.id)}
			<ReminderCard reminder={reminder} onToggleDone={noop} onCheckWithAi={noop} onEdit={noop} onSkip={noop} />
		{/each}
		<ReminderForm
			initial={sampleReminderInitial}
			onSubmit={(value) => {
				reminderSaved = `Đã tạo nhắc mẫu: ${value.title} · ${value.time} · ${value.repeat}`;
			}}
			onCancel={noop}
		/>
		{#if reminderSaved}
			<p class="m-0 rounded-block border border-mint-200 bg-mint-50 p-2.5 type-body text-green-700" role="status">
				{reminderSaved}
			</p>
		{/if}
		<WeatherRescheduleCard proposal={sampleRescheduleProposed} onAccept={noop} onKeep={noop} />
		<WeatherRescheduleCard proposal={sampleRescheduleKept} />
		<WeatherRescheduleCard proposal={sampleRescheduleAccepted} />
	</div>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">
			CareTemplateCard · TemplateTimeline · WeeklyHealthSummary
		</h3>
		<CareTemplateCard
			template={sampleCareTemplate}
			onViewTimeline={noop}
			onApply={noop}
		/>
		<CareTemplateCard
			template={sampleCareTemplatePending}
			onViewTimeline={noop}
			onApply={noop}
		/>
		<TemplateTimeline
			tasks={sampleTemplateTasks}
			title="Lịch mẫu — mốc ngày sau trồng"
			onToggleTask={noop}
			onCheckWithAi={noop}
		/>
		<WeeklyHealthSummary
			data={sampleWeeklyHealth}
			readingAloud={readingAloud}
			onReadAloud={() => (readingAloud = !readingAloud)}
		/>
	</div>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">WeatherPanel · SeasonalityPanel</h3>
		<WeatherPanel data={sampleWeatherPanel} onOpenAlert={noop} offline />
		<WeatherPanel data={{ ...sampleWeatherPanel, current: undefined, hourly: [], daily: [], sprayWindows: [], alerts: [] }} title="WeatherPanel (rỗng từng phần)" />
		<SeasonalityPanel
			data={sampleSeasonality}
			initialMonth={selectedSeasonMonth ?? 12}
			onselectMonth={(month) => (selectedSeasonMonth = month)}
		/>
	</div>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">
			HerdCard · FeedPlanCard · VaccinationTimeline · WeightSampleForm · EggCollectionEntry
		</h3>
		<HerdCard herd={sampleHerd} onOpen={noop} onRecordMovement={noop} />
		<FeedPlanCard
			plan={sampleFeedPlan}
			herdName={sampleHerd.name}
			onRecordFeed={() => (feedMessage = 'Đã mở ghi nhận cho ăn (mẫu Design System).')}
			onAdjust={noop}
		/>
		{#if feedMessage}
			<p class="m-0 rounded-block border border-mint-200 bg-mint-50 p-2.5 type-body text-green-700" role="status">
				{feedMessage}
			</p>
		{/if}
		<FeedPlanCard plan={sampleFeedPlanLow} herdName={sampleHerd.name} onRecordFeed={noop} onAdjust={noop} />
		<VaccinationTimeline items={sampleVaccinationItems} onRecord={noop} onCheckBeforeInject={noop} />
		<EggCollectionEntry
			safetyStatus="safe"
			initial={sampleEggSafeInitial}
			onSubmit={noop}
		/>
	</div>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">
			Trạng thái loading · lỗi · rỗng · offline · disabled
		</h3>
		<FarmSummaryCard loading />
		<FarmSummaryCard error="Mất kết nối mạng" onRetry={noop} />
		<FarmSummaryCard farm={null} />
		<WeatherAlertBanner loading />
		<WeatherAlertBanner error="Không lấy được cảnh báo cho xã này" onRetry={noop} />
		<WeatherAlertBanner alert={null} emptyMessage="Không có cảnh báo thời tiết cho xã này." />
		<UtilityShortcutGrid items={[]} loading />
		<UtilityShortcutGrid items={[]} error="Không tải được tiện ích" onRetry={noop} />
		<TodayTaskList tasks={[]} loading />
		<TodayTaskList tasks={[]} error="Không tải được việc hôm nay" onRetry={noop} />
		<TodayTaskList tasks={[]} offline />
		<HarvestUpcomingList items={[]} loading />
		<HarvestUpcomingList items={[]} error="Không tải được danh sách sắp thu hoạch" onRetry={noop} />
		<ProductionUnitCard loading />
		<ProductionUnitCard error="Không tải được đơn vị sản xuất" onRetry={noop} />
		<ProductionUnitCard unit={null} onAdd={noop} />
		<CropDetailHeader crop={null} loading />
		<CropDetailHeader error="Không tải được chi tiết cây" onRetry={noop} />
		<LogTimeline entries={[]} loading />
		<LogTimeline entries={[]} error="Không tải được nhật ký" onRetry={noop} />
		<LogTimeline entries={[]} offline />
		<ReminderForm error="Không lưu được nhắc việc" offline onCancel={noop} />
		<WeatherRescheduleCard loading />
		<WeatherRescheduleCard error="Không lấy được đề xuất dời lịch" onRetry={noop} />
		<WeatherRescheduleCard proposal={null} />
		<CareTemplateCard loading />
		<CareTemplateCard error="Không tải được quy trình mẫu" onRetry={noop} />
		<CareTemplateCard template={null} />
		<TemplateTimeline tasks={[]} loading />
		<TemplateTimeline tasks={[]} error="Không tải được lịch mẫu" onRetry={noop} />
		<TemplateTimeline tasks={[]} />
		<WeeklyHealthSummary loading />
		<WeeklyHealthSummary error="Không tải được tóm tắt tuần" onRetry={noop} />
		<WeeklyHealthSummary data={null} />
		<WeatherPanel loading />
		<WeatherPanel error="Không tải được dự báo thời tiết" onRetry={noop} />
		<WeatherPanel data={null} />
		<SeasonalityPanel loading />
		<SeasonalityPanel error="Không tải được lịch thời vụ" onRetry={noop} />
		<SeasonalityPanel data={null} />
		<HerdCard loading />
		<HerdCard error="Không tải được sổ đàn" onRetry={noop} />
		<HerdCard herd={null} onAdd={noop} />
		<FeedPlanCard loading />
		<FeedPlanCard error="Không tải được kế hoạch cho ăn" onRetry={noop} />
		<FeedPlanCard plan={null} />
		<VaccinationTimeline items={[]} loading />
		<VaccinationTimeline items={[]} error="Không tải được lịch tiêm phòng" onRetry={noop} />
		<VaccinationTimeline items={[]} />
		<EggCollectionEntry safetyStatus="safe" loading onSubmit={noop} />
		<EggCollectionEntry safetyStatus="forbidden" error="Không lưu được lượt thu trứng" offline onSubmit={noop} />
	</div>
</section>

<UtilityLibrarySheet
	bind:open={utilitySheetOpen}
	items={utilityShortcuts}
	groups={utilityGroups}
	onselect={noop}
/>
