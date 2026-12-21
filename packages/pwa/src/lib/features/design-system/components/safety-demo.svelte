<script lang="ts">
	import { onDestroy } from 'svelte';
	import Button from '#lib/components/Button.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import type { TimeSlotValue } from '#lib/components/TimeSlotPicker.svelte';
	import { LabelResultCard } from '#lib/features/camera';
	import {
		type ActionCheckVerdict,
		ActionCheckWizard,
		HarvestForm,
		type HarvestFormValue,
		PreHarvestCheckFlow,
		type ProductSource,
		RedAlertBanner,
		RedAlertSheet,
		SafetyWindowDetail,
		StructuredSymptomQuestionnaire,
		type SymptomAnswers
	} from '#lib/features/safety';
	import { sampleLabel, sampleLeafPreview } from './camera-samples';
	import {
		alternativePlansSample,
		doseRecommendations,
		extensionContactSample,
		preHarvestCautionSample,
		preHarvestNotYetSample,
		preHarvestSafeSample,
		safetyActionTypes,
		safetyProducts,
		safetyTargets,
		weatherAdviceCaution,
		weatherAdviceSafe
	} from './safety-samples';

	type ActionMode = 'label' | 'wizard';
	type PreHarvestSampleKey = 'safe' | 'caution' | 'not_yet';

	let mode = $state<ActionMode>('label');
	let step = $state<1 | 2 | 3 | 4>(2);
	let actionValue = $state('spray');
	let targetValue = $state('');
	let productValue = $state('abagreen');
	let productSource = $state<ProductSource>('label');
	let doseValue = $state<number | null>(10);
	let doseUnit = $state('ml/bình');
	let timeSlot = $state<TimeSlotValue>('now');
	let customDateTime = $state('');
	let verdict = $state<ActionCheckVerdict | null>(null);
	let verdictLoading = $state(false);
	let verdictError = $state('');
	let confirmed = $state(false);
	let reminded = $state(false);
	let actionMessage = $state('');
	let submitTimer: ReturnType<typeof setTimeout> | undefined;

	onDestroy(() => {
		if (submitTimer) clearTimeout(submitTimer);
	});

	const recommendation = $derived(doseRecommendations[productValue] ?? doseRecommendations.abagreen);
	const doseUnits = $derived([
		{ value: recommendation.unit, label: recommendation.unit, factorToBase: 1 }
	]);
	const weather = $derived(targetValue === 'dua_leo_g2' ? weatherAdviceCaution : weatherAdviceSafe);

	function targetLabel(): string {
		const target = safetyTargets.find((item) => item.id === targetValue);
		if (!target) return 'Đối tượng mẫu';
		return target.subtitle ? `${target.name} · ${target.subtitle}` : target.name;
	}

	function localRuleEngine(): ActionCheckVerdict {
		const product = safetyProducts.find((item) => item.id === productValue) ?? safetyProducts[0];
		const rec = doseRecommendations[product.id] ?? doseRecommendations.abagreen;
		const dose = doseValue ?? 0;
		const targetName = targetLabel();
		const safetyWindow = {
			targetName,
			productName: product.name,
			activeIngredient: product.activeIngredient,
			dose: `${dose} ${rec.unit}`,
			lastUsedAt: '15/12 07:30',
			safeAt: '22/12 07:30',
			remainingDays: 7,
			totalDays: 7
		};

		if (dose > rec.max) {
			return {
				level: 'C',
				conclusion: `Không nên phun ${product.name}: liều vượt khuyến cáo tối đa ${rec.max} ${rec.unit}, nguy cơ tồn dư.`,
				criteria: [
					{
						state: 'fail',
						text: `Liều ${dose} ${rec.unit} cao hơn khuyến cáo ${rec.min}–${rec.max} ${rec.unit}`
					},
					{ state: 'pass', text: 'Đúng đối tượng sâu tơ trên rau ăn lá' }
				],
				reasons: [
					{
						code: 'BR-PHI-01',
						label: 'Liều vượt khuyến cáo trên nhãn',
						detail: 'Nguy cơ tồn dư cao hơn và dễ gây hại cho cây.',
						remediation: `Giảm còn ${rec.min}–${rec.max} ${rec.unit}/bình hoặc dùng Bt-Green sinh học.`,
						severity: 'critical'
					}
				],
				alternatives: alternativePlansSample
			};
		}

		if (targetValue === 'dua_leo_g2') {
			return {
				level: 'B',
				conclusion: 'Cần cân nhắc: dự báo mưa 80% trong 24 giờ tới, nên phun sáng mai.',
				criteria: [
					{ state: 'pass', text: 'Đúng đối tượng và liều khuyến cáo' },
					{ state: 'warn', text: 'Dự báo mưa 80% lúc 15:00 chiều nay' }
				],
				reasons: [
					{
						code: 'BR-DC-06',
						label: 'Dự báo mưa trong 24 giờ',
						detail: 'Mưa 80% lúc 15:00 chiều nay, thuốc dễ bị rửa trôi.',
						remediation: 'Lùi sang sáng mai 18/12, 06:00–09:00.',
						severity: 'warning'
					}
				],
				safetyWindow
			};
		}

		if (dose < rec.min) {
			return {
				level: 'B',
				conclusion: `Cần cân nhắc: liều thấp hơn khuyến cáo (${rec.min}–${rec.max} ${rec.unit}), có thể không hiệu quả.`,
				criteria: [
					{ state: 'warn', text: `Liều ${dose} ${rec.unit} thấp hơn khuyến cáo` },
					{ state: 'pass', text: 'Đúng đối tượng sâu tơ trên rau ăn lá' }
				],
				reasons: [
					{
						code: 'BR-DC-01',
						label: 'Liều thấp hơn khuyến cáo',
						detail: 'Có thể không đủ hiệu lực phòng trừ.',
						remediation: `Tăng lên ${rec.min}–${rec.max} ${rec.unit}/bình theo nhãn.`,
						severity: 'warning'
					}
				],
				safetyWindow
			};
		}

		return {
			level: 'A',
			conclusion: `Phù hợp: phun đúng liều ${dose} ${rec.unit}, đúng đối tượng, thời tiết khô ráo 24 giờ tới.`,
			criteria: [
				{ state: 'pass', text: 'Đúng đối tượng sâu tơ trên rau ăn lá' },
				{ state: 'pass', text: `Đúng liều khuyến cáo ${rec.min}–${rec.max} ${rec.unit}` },
				{ state: 'pass', text: 'Không mưa trong 24 giờ tới' }
			],
			reasons: [
				{
					code: 'BR-DC-07',
					label: 'Không có điều kiện cứng nào',
					remediation: 'Giữ nguyên liều và thời điểm dự định.',
					severity: 'pass'
				}
			],
			safetyWindow
		};
	}

	function startFromLabel() {
		mode = 'wizard';
		step = 2;
		actionValue = 'spray';
		targetValue = '';
		productValue = 'abagreen';
		productSource = 'label';
		doseValue = 10;
		doseUnit = 'ml/bình';
		timeSlot = 'now';
		customDateTime = '';
		verdict = null;
		verdictError = '';
		verdictLoading = false;
		confirmed = false;
		reminded = false;
		actionMessage = '';
	}

	function startFromScratch() {
		mode = 'wizard';
		step = 1;
		actionValue = '';
		targetValue = '';
		productValue = '';
		productSource = 'inventory';
		doseValue = null;
		doseUnit = '';
		timeSlot = 'now';
		customDateTime = '';
		verdict = null;
		verdictError = '';
		verdictLoading = false;
		confirmed = false;
		reminded = false;
		actionMessage = '';
	}

	function resetLabelDemo() {
		if (submitTimer) clearTimeout(submitTimer);
		mode = 'label';
		step = 2;
		verdict = null;
		verdictError = '';
		verdictLoading = false;
		confirmed = false;
		reminded = false;
		actionMessage = '';
	}

	function runCheck() {
		if (verdictLoading) return;
		verdictError = '';
		verdictLoading = true;
		if (submitTimer) clearTimeout(submitTimer);
		submitTimer = setTimeout(() => {
			verdictLoading = false;
			verdict = localRuleEngine();
			step = 4;
			confirmed = false;
			reminded = false;
		}, 150);
	}

	function confirmAction() {
		if (!verdict) return;
		confirmed = true;
		actionMessage = `Đã ghi nhật ký mẫu: ${verdict.safetyWindow?.dose ?? ''} · ${targetLabel()}.`;
	}

	function handleActionSelect() {
		actionMessage = '';
	}

	function handleProductSelect(id: string) {
		doseUnit = doseRecommendations[id]?.unit ?? doseUnit;
	}

	let preharvestSample = $state<PreHarvestSampleKey>('safe');
	const preharvestResult = $derived(
		preharvestSample === 'safe'
			? preHarvestSafeSample
			: preharvestSample === 'caution'
				? preHarvestCautionSample
				: preHarvestNotYetSample
	);
	let preharvestNotice = $state('');
	let harvestTarget = $state('');
	let harvestSaved = $state<HarvestFormValue | null>(null);
	let harvestFormKey = $state(0);
	let harvestPhoto = $state('');

	function choosePreharvest(key: PreHarvestSampleKey) {
		preharvestSample = key;
		preharvestNotice = '';
		harvestSaved = null;
		harvestTarget = '';
	}

	function handlePreharvestHarvest() {
		harvestTarget = preharvestResult.targetName;
		preharvestNotice = `Chọn ghi nhận thu hoạch cho ${preharvestResult.targetName}.`;
	}

	function handlePreharvestRemind() {
		preharvestNotice = `Đã đặt nhắc ngày an toàn cho ${preharvestResult.targetName} (mẫu Design System).`;
	}

	function handleHarvestSubmit(value: HarvestFormValue) {
		harvestSaved = value;
		harvestFormKey += 1;
		harvestPhoto = '';
	}

	let redAlert = $state(false);
	let symptomSubmitted = $state(false);
	let symptomSummary = $state('');
	let redSheetOpen = $state(false);
	let redLogMessage = $state('');

	function handleSymptoms(answers: SymptomAnswers) {
		const deaths = typeof answers.deaths24h === 'number' ? answers.deaths24h : 0;
		const sick = typeof answers.sickCount === 'number' ? answers.sickCount : 0;
		symptomSubmitted = true;
		symptomSummary = `${sick} con có dấu hiệu, ${deaths} con chết trong 24 giờ`;
		redAlert = deaths >= 3 || sick >= 8;
		redLogMessage = '';
	}
</script>

<section
	aria-labelledby="action-check-demo-title"
	class="flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4"
>
	<div class="flex flex-col gap-1">
		<h2 id="action-check-demo-title" class="type-section m-0 text-ink">
			Kiểm tra trước hành động mẫu
		</h2>
		<p class="m-0 type-caption text-ink-2">
			Đọc nhãn AbaGreen → kiểm tra trước khi phun → kết luận A/B/C từ Rule Engine mẫu (chỉ để minh họa)
			→ ghi nhật ký → đếm ngược cách ly.
		</p>
	</div>

	{#if mode === 'label'}
		<LabelResultCard result={sampleLabel} onCheckBeforeSpray={startFromLabel} />
		<Button variant="tonal-green" size="m" full onclick={startFromScratch}>
			Bắt đầu kiểm tra từ đầu (4 bước)
		</Button>
	{:else}
		<ActionCheckWizard
			bind:step
			title="Kiểm tra trước khi phun"
			actionTypes={safetyActionTypes}
			bind:actionValue
			onActionSelect={handleActionSelect}
			targets={safetyTargets}
			bind:targetValue
			products={safetyProducts}
			bind:productValue
			bind:productSource
			onProductSelect={handleProductSelect}
			onCaptureLabel={() => {
				productSource = 'inventory';
				actionMessage = 'Đã chọn chụp nhãn (mẫu Design System).';
			}}
			bind:doseValue
			bind:doseUnit
			{doseUnits}
			recommendedMin={recommendation.min}
			recommendedMax={recommendation.max}
			recommendedUnit={recommendation.unit}
			bind:timeSlot
			bind:customDateTime
			weather={weather}
			onUseSuggestedTime={() => (timeSlot = 'morning')}
			{verdict}
			{verdictLoading}
			{verdictError}
			onSubmit={runCheck}
			onConfirm={confirmAction}
			onSecondaryAction={() => {
				confirmed = false;
				verdict = null;
				step = 2;
				actionMessage = '';
			}}
			onSelectAlternative={(plan) => {
				actionMessage = `Đã chọn phương án thay thế: ${plan.title} (mẫu Design System).`;
			}}
		/>

		{#if actionMessage}
			<InlineBanner tone="info" description={actionMessage} />
		{/if}

		{#if confirmed && verdict?.safetyWindow}
			<InlineBanner
				tone="safe"
				title="Đã ghi nhật ký"
				description={`${targetLabel()} · ${verdict.safetyWindow.productName ?? ''} · ${
					verdict.safetyWindow.dose ?? ''
				}`}
			/>
			<SafetyWindowDetail
				data={verdict.safetyWindow}
				reminderSet={reminded}
				onRemind={() => (reminded = true)}
			/>
		{/if}

		{#if step === 4 && verdict}
			<Button variant="tonal-green" size="m" full onclick={resetLabelDemo}>
				Làm lại mẫu kiểm tra
			</Button>
		{/if}
	{/if}
</section>

<section
	aria-labelledby="preharvest-demo-title"
	class="flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4"
>
	<div class="flex flex-col gap-1">
		<h2 id="preharvest-demo-title" class="type-section m-0 text-ink">
			Kiểm tra trước thu hoạch mẫu
		</h2>
		<p class="m-0 type-caption text-ink-2">
			Ba mẫu kết quả An toàn / Cần chú ý / Chưa nên, tách nhóm nhạy cảm, độ đầy đủ nhật ký và ghi nhận
			thu hoạch.
		</p>
	</div>

	<fieldset class="m-0 flex flex-wrap gap-2 border-0 p-0" aria-label="Chọn mẫu kết quả trước thu hoạch">
		<Button
			variant={preharvestSample === 'safe' ? 'primary' : 'tonal-green'}
			size="m"
			onclick={() => choosePreharvest('safe')}
		>
			Mẫu An toàn
		</Button>
		<Button
			variant={preharvestSample === 'caution' ? 'primary' : 'tonal-green'}
			size="m"
			onclick={() => choosePreharvest('caution')}
		>
			Mẫu Cần chú ý
		</Button>
		<Button
			variant={preharvestSample === 'not_yet' ? 'primary' : 'tonal-green'}
			size="m"
			onclick={() => choosePreharvest('not_yet')}
		>
			Mẫu Chưa nên
		</Button>
	</fieldset>

	<PreHarvestCheckFlow
		result={preharvestResult}
		onHarvestForAdults={handlePreharvestHarvest}
		onRemindSafeDate={handlePreharvestRemind}
	/>

	{#if preharvestNotice}
		<InlineBanner tone="info" description={preharvestNotice} />
	{/if}

	{#if harvestSaved}
		<InlineBanner
			tone="safe"
			title="Đã lưu lượt thu hoạch mẫu"
			description={`${harvestSaved.quantity} ${harvestSaved.unit} · chất lượng ${harvestSaved.quality} · mục đích ${harvestSaved.purpose}`}
		/>
	{/if}

	{#key harvestFormKey}
		<HarvestForm
			targetName={harvestTarget || preharvestResult.targetName}
			allowContinuous
			initial={{ harvestedAt: '2026-12-15T07:30' }}
			photoUrl={harvestPhoto}
			onPickPhoto={() => (harvestPhoto = sampleLeafPreview)}
			onRemovePhoto={() => (harvestPhoto = '')}
			onsubmit={handleHarvestSubmit}
		/>
	{/key}
</section>

<section
	aria-labelledby="red-alert-demo-title"
	class="flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4"
>
	<div class="flex flex-col gap-1">
		<h2 id="red-alert-demo-title" class="type-section m-0 text-ink">
			Cảnh báo đỏ &amp; bộ câu hỏi triệu chứng mẫu
		</h2>
		<p class="m-0 type-caption text-ink-2">
			Trả lời bộ câu hỏi triệu chứng có cấu trúc. Nếu Rule Engine mẫu phát hiện dấu hiệu nghi dịch,
			cảnh báo đỏ hiện trước khi phân tích ảnh.
		</p>
	</div>

	{#if redAlert}
		<RedAlertBanner onOpen={() => (redSheetOpen = true)} />
		<InlineBanner
			tone="danger"
			description="Đã dừng phân tích ảnh: ưu tiên cách ly và gọi thú y trước khi chẩn đoán."
		/>
	{:else if symptomSubmitted}
		<InlineBanner
			tone="info"
			description="Chưa có dấu hiệu cảnh báo đỏ (mô phỏng Rule Engine). Có thể tiếp tục phân tích ảnh."
		/>
	{/if}

	{#if redLogMessage}
		<InlineBanner tone="safe" description={redLogMessage} />
	{/if}

	<StructuredSymptomQuestionnaire onsubmit={handleSymptoms} />

	<RedAlertSheet
		bind:open={redSheetOpen}
		herdName="Gà thịt 30 con"
		reason={symptomSummary}
		signs={['Bỏ ăn', 'Thở gấp', 'Phân trắng xanh']}
		contact={extensionContactSample}
		onLogEvent={() => {
			redSheetOpen = false;
			redLogMessage = 'Đã ghi sự kiện nghi dịch vào sổ đàn (mẫu Design System).';
		}}
		onCall={() => {}}
	/>
</section>
