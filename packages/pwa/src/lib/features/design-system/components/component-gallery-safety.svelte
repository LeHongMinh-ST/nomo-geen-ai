<script lang="ts">
	import { SectionHeader, VerdictCard } from '#lib/components';
	import {
		ActionTypePicker,
		AlternativePlanList,
		DataCompletenessMeter,
		DisclaimerNote,
		DoseInput,
		ExtensionContactCard,
		FoodSafetyItemRow,
		FoodSafetyOverview,
		PreHarvestCheckFlow,
		ProductPicker,
		RuleCheckList,
		SafetyStatusBadge,
		SafetyWindowCard,
		SafetyWindowDetail,
		SensitiveGroupNotice,
		StructuredSymptomQuestionnaire,
		TargetPicker,
		WeatherWindowAdvice
	} from '#lib/features/safety';
	import SafetyDemo from './safety-demo.svelte';
	import {
		alternativePlansSample,
		extensionContactSample,
		foodSafetyItems,
		preHarvestNotYetSample,
		ruleItemsSample,
		safetyActionTypes,
		safetyProducts,
		safetyTargets,
		safetyWindowSafeSample,
		safetyWindowSample,
		weatherAdviceCaution,
		weatherAdviceSafe
	} from './safety-samples';

	const noop = () => {};
	const mlUnit = [{ value: 'ml/bình', label: 'ml/bình', factorToBase: 1 }];

	let reminderSet = $state(false);
	let selectedFoodItem = $state('');
</script>

<section class="flex flex-col gap-4">
	<SectionHeader title="Kiểm tra trước hành động &amp; an toàn thực phẩm" />
	<p class="m-0 type-caption text-ink-2">
		Component nhóm 4 trong <code class="font-mono text-12">features/safety</code>: kiểm tra trước
		hành động 4 bước, kết luận A/B/C từ Rule Engine (không tự tính/trung bình), cửa sổ an toàn, trung
		tâm an toàn thực phẩm, kiểm tra trước thu hoạch, ghi nhận thu hoạch và cảnh báo đỏ nghi dịch.
	</p>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-surface-tint p-4">
		<SafetyDemo />
	</div>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">
			ActionTypePicker · TargetPicker · ProductPicker
		</h3>
		<ActionTypePicker options={safetyActionTypes} value="spray" onselect={noop} />
		<TargetPicker options={safetyTargets} value="bap_cai_l6" onselect={noop} />
		<ProductPicker
			options={safetyProducts}
			value="abagreen"
			source="inventory"
			onSourceChange={noop}
			onselect={noop}
			onCaptureLabel={noop}
		/>
		<ProductPicker options={safetyProducts} source="label" onCaptureLabel={noop} />
	</div>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">DoseInput — đúng / cao / thấp / lỗi</h3>
		<DoseInput
			label="Liều đúng"
			value={10}
			unit="ml/bình"
			units={mlUnit}
			recommendedMin={10}
			recommendedMax={12}
			recommendedUnit="ml/bình"
			onchange={noop}
		/>
		<DoseInput
			label="Liều cao hơn khuyến cáo"
			value={15}
			unit="ml/bình"
			units={mlUnit}
			recommendedMin={10}
			recommendedMax={12}
			recommendedUnit="ml/bình"
			onchange={noop}
		/>
		<DoseInput
			label="Liều thấp hơn khuyến cáo"
			value={5}
			unit="ml/bình"
			units={mlUnit}
			recommendedMin={10}
			recommendedMax={12}
			recommendedUnit="ml/bình"
			onchange={noop}
		/>
		<DoseInput
			label="Liều (disabled, lỗi)"
			value={null}
			unit="ml/bình"
			units={mlUnit}
			error="Chưa chọn vật tư"
			disabled
		/>
	</div>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">WeatherWindowAdvice</h3>
		<WeatherWindowAdvice advice={weatherAdviceSafe} onUseSuggestedTime={noop} />
		<WeatherWindowAdvice advice={weatherAdviceCaution} onUseSuggestedTime={noop} />
		<WeatherWindowAdvice loading />
		<WeatherWindowAdvice error="Không lấy được dự báo cho xã này." onRetry={noop} />
	</div>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">VerdictCard mở rộng (base kit) — A/B/C</h3>
		<VerdictCard
			level="A"
			label="Phù hợp"
			context="Trước khi phun · Bắp cải luống 6"
			verdict="Phù hợp: phun đúng liều, thời tiết khô ráo 24 giờ tới."
			criteria={[
				{ state: 'pass', text: 'Đúng đối tượng sâu tơ' },
				{ state: 'pass', text: 'Đúng liều khuyến cáo 10–12 ml/bình' },
				{ state: 'pass', text: 'Không mưa trong 24 giờ tới' }
			]}
			ctaLabel="Xác nhận & ghi nhật ký"
			onCta={noop}
			secondaryCtaLabel="Đổi thời điểm"
			onSecondaryCta={noop}
			disclaimer="Kết luận do Rule Engine đưa ra; AI chỉ diễn giải thêm."
		/>
		<VerdictCard
			level="B"
			label="Cần cân nhắc"
			context="Trước khi phun · Dưa leo giàn 2"
			verdict="Cần cân nhắc: dự báo mưa 80% trong 24 giờ tới, nên phun sáng mai."
			criteria={[
				{ state: 'pass', text: 'Đúng đối tượng và liều khuyến cáo' },
				{ state: 'warn', text: 'Dự báo mưa 80% lúc 15:00 chiều nay' }
			]}
			ctaLabel="Nhắc tôi phun sáng mai"
			onCta={noop}
			secondaryCtaLabel="Đổi thời điểm"
			onSecondaryCta={noop}
			disclaimer="Kết luận do Rule Engine đưa ra; AI chỉ diễn giải thêm."
		/>
		<VerdictCard
			level="C"
			label="Không nên"
			context="Trước khi phun · Bắp cải luống 6"
			verdict="Không nên phun: liều vượt khuyến cáo tối đa, nguy cơ tồn dư."
			criteria={[
				{ state: 'fail', text: 'Liều 15 ml/bình cao hơn khuyến cáo 10–12 ml/bình' },
				{ state: 'pass', text: 'Đúng đối tượng sâu tơ' }
			]}
			ctaLabel="Vẫn ghi nhật ký (thực hiện dù có cảnh báo)"
			onCta={noop}
			secondaryCtaLabel="Xem phương án thay thế"
			onSecondaryCta={noop}
			disclaimer="Kết luận do Rule Engine đưa ra; AI chỉ diễn giải thêm."
		/>
	</div>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">
			RuleCheckList · AlternativePlanList · DisclaimerNote
		</h3>
		<RuleCheckList items={ruleItemsSample} />
		<AlternativePlanList plans={alternativePlansSample} onselect={noop} />
		<DisclaimerNote />
	</div>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">
			SafetyStatusBadge · SafetyWindowCard · SafetyWindowDetail · SensitiveGroupNotice
		</h3>
		<div class="flex flex-wrap items-center gap-2">
			<SafetyStatusBadge status="safe" />
			<SafetyStatusBadge status="waiting" />
			<SafetyStatusBadge status="caution" />
			<SafetyStatusBadge status="forbidden" />
		</div>
		<SafetyWindowCard data={safetyWindowSample} onOpenDetail={noop} />
		<SafetyWindowCard data={safetyWindowSafeSample} />
		<SafetyWindowDetail
			data={safetyWindowSample}
			reminderSet={reminderSet}
			onRemind={() => (reminderSet = true)}
		/>
		<SensitiveGroupNotice
			adultsSafeAt="15/12"
			sensitiveSafeAt="17/12"
			groups={['Trẻ nhỏ', 'Người cao tuổi']}
		/>
		<div class="flex flex-col gap-3">
			<DataCompletenessMeter value={95} />
			<DataCompletenessMeter value={80} />
			<DataCompletenessMeter value={60} />
		</div>
	</div>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">
			FoodSafetyOverview · FoodSafetyItemRow
		</h3>
		<FoodSafetyOverview
			items={foodSafetyItems}
			onselect={(item) => (selectedFoodItem = item.name)}
		/>
		{#if selectedFoodItem}
			<p class="m-0 type-caption text-green-700">Đã chọn: {selectedFoodItem}</p>
		{/if}
		<FoodSafetyItemRow item={foodSafetyItems[1]} />
		<div class="flex flex-col gap-2">
			<span class="type-caption text-ink-2">Bản chỉ có tóm tắt số lượng</span>
			<FoodSafetyOverview
				summary={{ safe: 5, waiting: 4, caution: 1, forbidden: 0 }}
			/>
		</div>
	</div>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">
			ExtensionContactCard · trạng thái lỗi, loading &amp; disabled (nhóm 4)
		</h3>
		<ExtensionContactCard contact={extensionContactSample} onCall={noop} />
		<ExtensionContactCard contact={null} />
		<ActionTypePicker options={[]} loading />
		<TargetPicker options={[]} error="Không tải được đối tượng." onRetry={noop} />
		<ProductPicker options={[]} loading />
		<RuleCheckList items={[]} loading />
		<SafetyWindowDetail loading />
		<FoodSafetyOverview loading />
		<PreHarvestCheckFlow result={preHarvestNotYetSample} />
		<PreHarvestCheckFlow error="Mất kết nối khi kiểm tra." onRetry={noop} disabled />
		<StructuredSymptomQuestionnaire error="Mất kết nối" offline />
	</div>
</section>
