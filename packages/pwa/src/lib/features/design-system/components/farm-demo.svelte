<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import {
		EggCollectionEntry,
		type EggCollectionValue,
		HerdCard,
		HerdMovementSheet,
		type HerdMovementValue,
	LogAdjustmentSheet,
		type LogEntry,
	LogFilterBar,
		LogTimeline,
		type QuickLogOption,
		QuickLogSheet,
		type TodayTask,
		TodayTaskList,
		type VaccinationItem,
		VaccinationRecordSheet,
		VaccinationTimeline,
		WeightSampleForm
	} from '#lib/features/farm';
	import {
		sampleEggInitial,
		sampleHerd,
		sampleLogEntries,
		sampleMovementInitial,
		sampleTodayTasks,
		sampleVaccinationItems,
		sampleVaccinationRecordInitial,
		sampleWeightInitial
	} from './farm-samples';

	const eventLabels: Record<HerdMovementValue['type'], string> = {
		add: 'Nhập thêm',
		death: 'Chết',
		cull: 'Loại',
		sell: 'Bán',
		slaughter: 'Giết mổ'
	};

	let nextId = 100;
	let tasks = $state<TodayTask[]>(sampleTodayTasks.map((task) => ({ ...task })));
	let taskMessage = $state('');
	let logEntries = $state<LogEntry[]>(sampleLogEntries.map((entry) => ({ ...entry })));
	let filterSearch = $state('');
	let filterKind = $state('all');
	let filterSource = $state<LogEntry['source'] | 'all'>('all');
	let adjustOpen = $state(false);
	let entryToAdjust = $state<LogEntry | null>(null);
	let quickOpen = $state(false);
	let logMessage = $state('');
	let quickMessage = $state('');
	let herdCount = $state(sampleHerd.count ?? 0);
	let movementOpen = $state(false);
	let movementHistory = $state<string[]>([]);
	let herdMessage = $state('');
	let weightMessage = $state('');
	let eggMessage = $state('');
	let vaccinationItems = $state<VaccinationItem[]>(
		sampleVaccinationItems.map((item) => ({ ...item }))
	);
	let recordOpen = $state(false);
	let selectedVaccine = $state<VaccinationItem | null>(null);
	let vaccineMessage = $state('');

	const herdView = $derived({ ...sampleHerd, count: herdCount });

	const filteredEntries = $derived.by(() => {
		const needle = filterSearch.trim().toLowerCase();
		return logEntries.filter((entry) => {
			if (filterKind !== 'all' && entry.kind !== filterKind) return false;
			if (filterSource !== 'all' && entry.source !== filterSource) return false;
			if (!needle) return true;
			const haystack = [entry.title, entry.targetName, entry.detail, entry.note]
				.filter(Boolean)
				.join(' ')
				.toLowerCase();
			return haystack.includes(needle);
		});
	});

	function toggleTaskDone(task: TodayTask) {
		tasks = tasks.map((item) =>
			item.id === task.id
				? item.status === 'done'
					? { ...item, status: 'pending' as const, doneAt: undefined }
					: { ...item, status: 'done' as const, doneAt: '15/12 07:45' }
				: item
		);
		taskMessage =
			task.status === 'done'
				? `Đã hoàn tác việc: ${task.title}.`
				: `Đã đánh dấu việc thường: ${task.title} (mẫu Design System).`;
	}

	function handleTaskAiCheck(task: TodayTask) {
		taskMessage = `Đã mở kiểm tra với AI cho: ${task.title} — chưa ghi nhật ký.`;
	}

	function quickKind(option: QuickLogOption): LogEntry['kind'] {
		if (option.value === 'water') return 'water';
		if (option.value === 'feed') return 'feed';
		if (option.value === 'egg') return 'egg';
		if (option.value === 'weigh') return 'weigh';
		if (option.value === 'spray') return 'spray';
		if (option.value === 'fertilize') return 'fertilize';
		return 'note';
	}

	function handleQuickSelect(option: QuickLogOption) {
		const next: LogEntry = {
			id: `quick-${nextId++}`,
			kind: quickKind(option),
			title: option.label,
			targetName: option.value === 'egg' ? 'Gà mái đẻ · 12 con' : 'Cải ngọt · Luống 2',
			detail: 'Ghi nhanh từ tiện ích mẫu',
			occurredAtLabel: '15/12 07:50',
			dateGroupLabel: 'Hôm nay · 15/12',
			source: 'manual',
			syncState: 'pending',
			authorName: 'Cô Lan'
		};
		logEntries = [next, ...logEntries];
		quickMessage = `Đã ghi nhật ký: ${option.label} — đang chờ đồng bộ.`;
	}

	function handleQuickAiCheck(option: QuickLogOption) {
		quickMessage = `Đã chuyển ${option.label} sang kiểm tra với AI — không ghi thẳng nhật ký.`;
	}

	function openAdjustment(entry: LogEntry) {
		entryToAdjust = entry;
		adjustOpen = true;
	}

	function submitAdjustment(value: { entryId: string; correctedValue: string; reason: string; note?: string }) {
		const original = logEntries.find((entry) => entry.id === value.entryId);
		if (!original) return;
		const adjustment: LogEntry = {
			id: `adjust-${nextId++}`,
			kind: original.kind,
			title: `Bản điều chỉnh · ${original.title}`,
			targetName: original.targetName,
			detail: value.correctedValue,
			occurredAtLabel: '15/12 08:05',
			dateGroupLabel: 'Hôm nay · 15/12',
			source: 'manual',
			adjustsEntryId: original.id,
			adjustmentReason: value.reason,
			note: value.note,
			syncState: 'pending',
			authorName: 'Cô Lan'
		};
		logEntries = [adjustment, ...logEntries];
		adjustOpen = false;
		logMessage = 'Đã lưu bản điều chỉnh — bản ghi gốc vẫn được giữ nguyên.';
	}

	function submitMovement(value: HerdMovementValue) {
		const delta = value.type === 'add' ? value.count : -value.count;
		const nextCount = herdCount + delta;
		herdCount = nextCount;
		const label = eventLabels[value.type];
		movementHistory = [`15/12 08:00 · ${label} ${value.count} con`, ...movementHistory];
		herdMessage = `Đã ghi biến động: ${label} ${value.count} con — tồn đàn mới ${nextCount} con.`;
		movementOpen = false;
	}

	function submitWeight(value: { sampleCount: number; averageWeightKg: number }) {
		const kg = String(value.averageWeightKg).replace('.', ',');
		weightMessage = `Đã lưu cân mẫu: ${value.sampleCount} con · ${kg} kg/con.`;
	}

	function submitEgg(value: EggCollectionValue) {
		const flag = value.flaggedForDiscard ? 'gắn cờ Không nên dùng' : 'an toàn để dùng';
		eggMessage = `Đã lưu ${value.count} quả · ${flag} (mẫu).`;
	}

	function openVaccineRecord(item: VaccinationItem) {
		selectedVaccine = item;
		recordOpen = true;
	}

	function checkBeforeInject(item: VaccinationItem) {
		vaccineMessage = `Đã mở kiểm tra trước khi tiêm cho: ${item.name}.`;
	}

	function formatIsoLabel(value: string): string {
		const [datePart, timePart] = value.split('T');
		const [year, month, day] = datePart.split('-');
		if (!year || !month || !day) return value;
		return `${day}/${month}${timePart ? ` ${timePart.slice(0, 5)}` : ''}`;
	}

	function submitVaccination(value: {
		itemId?: string;
		vaccineName: string;
		vaccinatedAt: string;
	}) {
		if (value.itemId) {
			const doneLabel = `Đã tiêm ${formatIsoLabel(value.vaccinatedAt)}`;
			vaccinationItems = vaccinationItems.map((item) =>
				item.id === value.itemId
					? { ...item, status: 'done' as const, doneAtLabel: doneLabel }
					: item
			);
			vaccineMessage = `Đã lưu mũi tiêm: ${value.vaccineName} · ${doneLabel}.`;
		}
		recordOpen = false;
	}
</script>

<section
	aria-labelledby="farm-demo-title"
	class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4"
>
	<div class="flex flex-col gap-1">
		<h2 id="farm-demo-title" class="type-section m-0 text-ink">Mẫu trang trại, nhật ký &amp; sổ đàn</h2>
		<p class="m-0 type-caption text-ink-2">
			Demo tương tác nhóm 5: việc bón/phun/dùng thuốc chỉ mở “Kiểm tra với AI” (không ghi thẳng nhật
			ký), điều chỉnh nhật ký giữ nguyên bản gốc, biến động đàn theo sự kiện, cờ “Không nên dùng” cho
			trứng khi đang ngưng thuốc.
		</p>
	</div>

	<section
		aria-label="Trang trại &amp; việc hôm nay mẫu"
		class="flex flex-col gap-3 rounded-card border border-card-border-soft bg-surface-tint p-3"
	>
		<TodayTaskList
			tasks={tasks}
			onToggleDone={toggleTaskDone}
			onCheckWithAi={handleTaskAiCheck}
			offline
		/>
		{#if taskMessage}
			<p class="m-0 rounded-block border border-mint-200 bg-mint-50 p-2.5 type-body text-green-700" role="status">
				{taskMessage}
			</p>
		{/if}
	</section>

	<section
		aria-label="Nhật ký điều chỉnh &amp; ghi nhanh mẫu"
		class="flex flex-col gap-3 rounded-card border border-card-border-soft bg-surface-tint p-3"
	>
		<div class="flex flex-wrap gap-2">
			<Button variant="tonal-green" size="m" onclick={() => (quickOpen = true)}>
				<Icon name="plus" size={18} strokeWidth={2} />
				Mở ghi nhanh mẫu
			</Button>
			<Button variant="tonal-blue" size="m" onclick={() => (filterSource = 'voice')}>
				Lọc nguồn giọng nói (mẫu)
			</Button>
		</div>
		<LogFilterBar
			bind:search={filterSearch}
			bind:kind={filterKind}
			bind:source={filterSource}
			resultCount={filteredEntries.length}
			totalCount={logEntries.length}
		/>
		{#if logMessage}
			<p class="m-0 rounded-block border border-mint-200 bg-mint-50 p-2.5 type-body text-green-700" role="status">
				{logMessage}
			</p>
		{/if}
		{#if quickMessage}
			<p class="m-0 rounded-block border border-blue-200 bg-blue-50 p-2.5 type-body text-ink-blue" role="status">
				{quickMessage}
			</p>
		{/if}
		<LogTimeline
			entries={filteredEntries}
			title="Nhật ký mẫu (điều chỉnh không xóa cứng)"
			onAdjust={openAdjustment}
			offline
		/>
	</section>

	<section
		aria-label="Sổ đàn gà mẫu"
		class="flex flex-col gap-3 rounded-card border border-card-border-soft bg-surface-tint p-3"
	>
		<HerdCard herd={herdView} onRecordMovement={() => (movementOpen = true)} />
		{#if herdMessage}
			<p class="m-0 rounded-block border border-mint-200 bg-mint-50 p-2.5 type-body text-green-700" role="status">
				{herdMessage}
			</p>
		{/if}
		{#if movementHistory.length > 0}
			<ul class="m-0 flex list-none flex-col gap-1 p-0">
				{#each movementHistory as line, index (index)}
					<li class="type-caption text-ink-2">Biến động đã ghi: {line}</li>
				{/each}
			</ul>
		{/if}
		<WeightSampleForm initial={sampleWeightInitial} onSubmit={submitWeight} />
		{#if weightMessage}
			<p class="m-0 rounded-block border border-mint-200 bg-mint-50 p-2.5 type-body text-green-700" role="status">
				{weightMessage}
			</p>
		{/if}
		<VaccinationTimeline
			items={vaccinationItems}
			onRecord={openVaccineRecord}
			onCheckBeforeInject={checkBeforeInject}
		/>
		{#if vaccineMessage}
			<p class="m-0 rounded-block border border-blue-200 bg-blue-50 p-2.5 type-body text-ink-blue" role="status">
				{vaccineMessage}
			</p>
		{/if}
		<EggCollectionEntry
			safetyStatus="forbidden"
			withdrawalUntilLabel="30/12 17:00"
			initial={sampleEggInitial}
			onSubmit={submitEgg}
		/>
		{#if eggMessage}
			<p class="m-0 rounded-block border border-red-border bg-red-wash p-2.5 type-body text-red-ink" role="status">
				{eggMessage}
			</p>
		{/if}
	</section>

</section>

<QuickLogSheet
	bind:open={quickOpen}
	offline
	onselect={handleQuickSelect}
	onCheckWithAi={handleQuickAiCheck}
/>
<LogAdjustmentSheet
	bind:open={adjustOpen}
	entry={entryToAdjust}
	onSubmit={submitAdjustment}
/>
<HerdMovementSheet
	bind:open={movementOpen}
	herdName={sampleHerd.name}
	currentCount={herdCount}
	initial={sampleMovementInitial}
	onSubmit={submitMovement}
	onPickPhoto={() => {}}
/>
<VaccinationRecordSheet
	bind:open={recordOpen}
	item={selectedVaccine}
	initial={sampleVaccinationRecordInitial}
	onSubmit={submitVaccination}
/>
