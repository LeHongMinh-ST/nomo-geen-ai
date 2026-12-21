<script lang="ts">
	import {
		Accordion,
		ActionSheet,
		AudioPlayer,
		Avatar,
		Button,
		CarouselDots,
		Checkbox,
		DateTimePicker,
		InlineBanner,
		NumberUnitInput,
		OnboardingSlides,
		OtpInput,
		PhoneField,
		ProgressBar,
		ProgressSteps,
		Radio,
		ResendTimer,
		SectionHeader,
		SelectCombobox,
		type SelectOption,
		SettingRow,
		ShareSheet,
		Switch,
		TextAreaField,
		TimeSlotPicker,
		type TimeSlotValue,
		VoiceNote,
		WizardStepper
	} from '#lib/components';
	import {
		AiAnswerCard,
		AiProcessingSteps,
		ChatHistoryList,
		SuggestedQuestionChips
	} from '#lib/features/assistant';
	import {
		AssistantQuestionBubble,
		type CaptureChoice,
		CaptureStatusBanner,
		DraftConfirmationCard,
		DraftEditSheet,
		type EntityDraft,
		IntentClarifySheet,
		OfflineCaptureQueue,
		UserTranscriptBubble,
		VoiceCaptureSheet,
		VoiceMicFab
	} from '#lib/features/capture';
	import { HOUSEHOLD_GOAL_LABELS } from '#lib/kernel/household-profile';
	import CaptureConversationDemo from './capture-conversation-demo.svelte';

	const speciesOptions: SelectOption[] = [
		{ value: 'cai_ngot', label: 'Cải ngọt', description: 'Rau ăn lá · phổ biến', icon: 'trong-trot' },
		{ value: 'cai_xanh', label: 'Cải xanh', description: 'Rau ăn lá' },
		{ value: 'cai_be', label: 'Cải bẹ', description: 'Rau ăn lá' },
		{ value: 'ca_chua', label: 'Cà chua', description: 'Rau ăn quả' }
	];

	const areaUnits = [
		{ value: 'm²', label: 'm²', factorToBase: 1 },
		{ value: 'sào', label: 'sào BB', factorToBase: 360 },
		{ value: 'công', label: 'công NB', factorToBase: 1000 }
	];

	const wizardSteps = [
		{ value: 'location', label: 'Vị trí' },
		{ value: 'type', label: 'Loại hình' },
		{ value: 'species', label: 'Cây/con', optional: true },
		{ value: 'detail', label: 'Chi tiết' },
		{ value: 'goal', label: 'Mục tiêu', optional: true }
	];

	const progressSteps = [
		{ label: 'Nhận diện cây', status: 'done' as const },
		{ label: 'Phân tích triệu chứng', status: 'active' as const },
		{ label: 'Đối chiếu dữ liệu bệnh', status: 'pending' as const }
	];

	const accordionItems = [
		{
			id: 'withdrawal',
			title: 'Thời gian cách ly là gì?',
			content: 'Là khoảng thời gian phải chờ sau lần phun thuốc cuối trước khi thu hoạch để bảo đảm dư lượng còn trong ngưỡng an toàn.'
		},
		{
			id: 'wash',
			title: 'Rửa rau có loại bỏ hết thuốc không?',
			content: 'Rửa và ngâm giúp giảm bớt một phần dư lượng bề mặt nhưng không thay thế việc chờ đủ thời gian cách ly.'
		}
	];

	const questions = [
		{ value: 'tomato-leaf', label: 'Lá cà chua bị vàng?' },
		{ value: 'spray-today', label: 'Phun thuốc hôm nay được không?' },
		{ value: 'fish-surface', label: 'Cá nổi đầu buổi sáng phải làm sao?' }
	];

	const historyItems = [
		{ id: 'h1', title: 'Lá cà chua bị vàng', preview: 'Có thể do thiếu đạm hoặc nấm lá…', timestamp: 'Hôm qua', contextLabel: 'Cà chua L1' },
		{ id: 'h2', title: 'Phun thuốc hôm nay được không?', preview: 'Dự báo mưa 80% buổi chiều…', timestamp: '15/12', contextLabel: 'Dưa leo giàn 2' }
	];

	const answerData = {
		question: 'Cải ngọt còn 2 ngày nữa mới hết cách ly, có nên hái không?',
		conclusion: 'Chưa nên hái. Cải ngọt còn trong thời gian cách ly của lần phun gần nhất.',
		details: [
			'Lần phun cuối ngày 15/12, thời gian cách ly 7 ngày.',
			'Ngày an toàn sớm nhất là 22/12/2026 theo giờ phun.',
			'Rửa hoặc nấu chín không loại bỏ hết tồn dư.'
		],
		sources: [
			{ title: 'Nhật ký Luống 6 · Cải ngọt', subtitle: 'Phun AbaGreen 3.6EC ngày 15/12' },
			{ title: 'Kho tri thức an toàn thực phẩm', subtitle: 'Đã duyệt' }
		],
		confidence: 0.96,
		disclaimer: 'Đánh giá sơ bộ dựa trên thông tin đã ghi; không thay thế xét nghiệm dư lượng.'
	};

	const sampleDraft: EntityDraft = {
		draft_version: 4,
		intent: 'create_crop_planting',
		schema_version: 'crop_planting@1',
		bundle: [
			{
				entity_type: 'SITE',
				operation: 'create',
				payload: { type: 'luong', name: 'Luống cải ngọt 1', area_m2: 10, area_precision: 'approx' }
			},
			{
				entity_type: 'PRODUCTION_UNIT',
				operation: 'create',
				payload: {
					domain: 'CROP',
					species_id: 'cai_ngot',
					variety: null,
					start_date: '2026-12-15',
					planting_method: 'sowing'
				}
			},
			{
				entity_type: 'EVENT_LOG',
				operation: 'create',
				payload: { event_type: 'planting', date: '2026-12-15', time_precision: 'day' }
			}
		],
		field_provenance: [
			{ path: 'bundle[0].payload.area_m2', value: 10, source: 'user_voice', raw: 'khoảng 10 mét vuông', status: 'approx' },
			{ path: 'bundle[1].payload.species_id', value: 'cai_ngot', source: 'user_chip', status: 'confirmed' },
			{ path: 'bundle[1].payload.variety', value: null, source: 'user_skip', status: 'deferred' }
		],
		missing_required: [],
		missing_recommended: ['plant_count'],
		warnings: [],
		requires_confirmation: true,
		species_status: 'VERIFIED',
		schedule_preview: [{ label: 'Tưới nước', date: '16/12/2026 17:00' }]
	};

	const captureOptions: CaptureChoice[] = [
		{ value: 'cai_ngot', label: 'Cải ngọt' },
		{ value: 'cai_xanh', label: 'Cải xanh' },
		{ value: 'cai_be', label: 'Cải bẹ' }
	];

	const locationOptions: SelectOption[] = [
		{ value: 'ha_noi', label: 'Hà Nội' },
		{ value: 'bac_ninh', label: 'Bắc Ninh' }
	];

	const actionItems = [
		{ value: 'water', label: 'Tưới nước', description: 'Ghi nhanh hoặc kiểm tra thời điểm', icon: 'tuoi' as const, tone: 'info' as const },
		{ value: 'fertilize', label: 'Bón phân', description: 'Kiểm tra liều trước khi ghi', icon: 'thuc-an' as const, tone: 'safe' as const },
		{ value: 'spray', label: 'Phun thuốc', description: 'Bắt buộc kiểm tra trước hành động', icon: 'vat-tu' as const, tone: 'warn' as const }
	];

	let selectedSpecies = $state('');
	let multiSpecies = $state<string[]>([]);
	let areaValue = $state<number | null>(0.5);
	let areaUnit = $state('sào');
	let plantDate = $state('2026-12-15T07:00');
	let timeSlot = $state<TimeSlotValue>('now');
	let phone = $state('');
	let note = $state('');
	let checked = $state(true);
	let radioValue = $state('family');
	let switchOn = $state(false);
	let otp = $state('');
	let actionOpen = $state(false);
	let shareOpen = $state(false);
	let editOpen = $state(false);
	let clarifyOpen = $state(false);
	let voiceOpen = $state(false);
	let saved = $state(false);
	let speciesChoice = $state('');
	let slideIndex = $state(0);
	let wizardCurrent = $state(1);
	let progressValue = $state(64);

	$effect(() => {
		if (!saved) return;
		const timer = setTimeout(() => (saved = false), 3500);
		return () => clearTimeout(timer);
	});
	let lazyAttempt = $state(0);
</script>

<section class="flex flex-col gap-3">
	<SectionHeader title="Form & chọn liệu" />
	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<SelectCombobox
			label="Loại cây"
			options={speciesOptions}
			bind:value={selectedSpecies}
			hint="Tìm theo tên hoặc mô tả"
		/>
		<NumberUnitInput
			label="Diện tích"
			bind:value={areaValue}
			bind:unit={areaUnit}
			units={areaUnits}
			baseUnit="m²"
			approx
			status="ok"
			statusMessage="Đã quy đổi về m² để tính liều"
		/>
		<DateTimePicker label="Ngày trồng" mode="datetime" bind:value={plantDate} hint="Không dùng pickernative" />
		<TimeSlotPicker label="Thời điểm thực hiện" bind:value={timeSlot} />
		<PhoneField bind:value={phone} hint="Dùng cho OTP và liên hệ khuyến nông" />
		<TextAreaField label="Ghi chú" placeholder="Thông tin thêm" bind:value={note} />
		<div class="flex flex-col gap-2.5">
			<Checkbox label="Tự bỏ qua khi trời mưa" description="Áp dụng cho nhắc tưới/bón" bind:checked={checked} />
			<Radio
				name="gallery-goal"
				value="family"
				label={HOUSEHOLD_GOAL_LABELS.family_food}
				checked={radioValue === 'family'}
				onchange={(value) => (radioValue = value)}
			/>
			<Radio
				name="gallery-goal"
				value="sell"
				label={HOUSEHOLD_GOAL_LABELS.market_sale}
				checked={radioValue === 'sell'}
				onchange={(value) => (radioValue = value)}
			/>
			<Switch label="Thông báo buổi sáng" description="Gom nhắc việc trong ngày thành 1 thông báo" bind:checked={switchOn} />
		</div>
		<div class="flex flex-col gap-2">
			<span class="text-15 font-medium text-ink">Mã OTP</span>
			<OtpInput bind:value={otp} />
			<ResendTimer cooldown={5} />
		</div>
		<div class="flex flex-wrap gap-2">
			<Button variant="tonal-green" size="m" onclick={() => (actionOpen = true)}>Mở ActionSheet mẫu</Button>
			<Button variant="tonal-blue" size="m" onclick={() => (shareOpen = true)}>Mở ShareSheet mẫu</Button>
			<Button variant="tonal-green" size="m" onclick={() => (clarifyOpen = true)}>Thử phân loại ý định</Button>
		</div>
	</div>
</section>

<section class="flex flex-col gap-3">
	<SectionHeader title="Trạng thái, tiến trình & media" />
	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<InlineBanner
			tone="warn"
			title="Dự báo mưa lớn chiều nay"
			description="Cân nhắc dời lịch phun thuốc sang sáng mai."
		/>
		<ProgressBar label="Tiến độ phân tích ảnh" value={progressValue} showValue />
		<WizardStepper steps={wizardSteps} current={wizardCurrent} onStepClick={(index) => (wizardCurrent = index)} />
		<ProgressSteps steps={progressSteps} />
		<Accordion items={accordionItems} initialOpen={['withdrawal']} />
		<div class="flex items-center gap-3">
			<Avatar name="Cô Lan" online />
			<Avatar name="Chú Hùng" size="sm" />
			<Avatar name="Bác sĩ thú y" size="lg" />
		</div>
		<SettingRow
			title="Thông báo buổi sáng"
			description="Gom nhắc việc cùng ngày"
			icon="thong-bao"
			valueText="07:00"
			onclick={() => {}}
		/>
		<AudioPlayer label="Bản ghi hôm nay" duration={4} />
		<VoiceNote
			label="Ghi âm nhanh"
			duration={3}
			transcript="Sáng nay cho 30 gà ăn 3 kg cám"
		/>
		<CarouselDots count={3} current={slideIndex} onselect={(index) => (slideIndex = index)} />
		<div class="overflow-hidden rounded-card border border-card-border">
			<OnboardingSlides
				slides={[
					{ title: 'Hỏi gì cũng có AI', description: 'Trợ lý AI đồng hành ngoài vườn, trong chuồng, ngoài ao.' },
					{ title: 'Phun đúng – thu hoạch an toàn', description: 'Kiểm tra trước khi dùng và đếm ngược thời gian cách ly.' },
					{ title: 'Rau nhà – bữa ăn khỏe', description: 'Ghi nhật ký dễ dàng bằng giọng nói và chip chọn nhanh.' }
				]}
				class="min-h-0"
			/>
		</div>
	</div>
</section>

	{#key lazyAttempt}
		{#await import('./component-gallery-charts.svelte')}
			<p class="m-0 type-caption text-ink-2" role="status">Đang tải biểu đồ…</p>
		{:then module}
			{@const GalleryCharts = module.default}
			<GalleryCharts />
		{:catch}
			<InlineBanner
				tone="warn"
				description="Không tải được mẫu biểu đồ."
				actionLabel="Thử lại"
				onAction={() => (lazyAttempt += 1)}
			/>
		{/await}
	{/key}

	<section class="flex flex-col gap-3">
		<SectionHeader title="Trạng thái lỗi & disabled" />
		<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
			<SelectCombobox
				label="Tỉnh/Thành (lỗi)"
				options={locationOptions}
				error="Vui lòng chọn tỉnh/thành"
			/>
			<SelectCombobox label="Đang tải danh mục" options={[]} loading />
			<SelectCombobox
				label="Chọn nhiều cây (multi)"
				options={speciesOptions}
				multiple
				bind:values={multiSpecies}
				hint="Chọn tối đa 4 ứng viên; có nút Xong để đóng"
			/>
			<NumberUnitInput
				label="Liều lượng (vượt khuyến cáo)"
				value={12}
				unit="ml"
				units={[{ value: 'ml', label: 'ml', factorToBase: 1 }]}
				status="error"
				statusMessage="Cao hơn khuyến cáo 20%"
				approx
			/>
			<DateTimePicker label="Ngày phun (lỗi)" error="Ngày không hợp lệ" />
			<Checkbox label="Đã đọc hướng dẫn" required error="Cần xác nhận trước khi lưu" />
			<Radio name="gallery-error-radio" value="a" label="Chọn phương án A" checked={false} error="Chọn một mục" />
			<Switch label="Tự bỏ qua khi mưa" disabled description="Đang khóa trong mẫu này" />
			<TextAreaField label="Ghi chú (lỗi)" error="Tối đa 200 ký tự" />
		</div>
	</section>

<section class="flex flex-col gap-3">
	<SectionHeader title="Hội thoại 0-text & Trợ lý AI" />
	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<div class="flex items-center gap-3">
			<VoiceMicFab size="lg" onclick={() => (voiceOpen = true)} />
			<p class="m-0 type-body text-ink-2">Nhấn nút micro để mở luồng “Nói để ghi”.</p>
		</div>
		<UserTranscriptBubble
			text="Hôm nay tôi vừa trồng 1 luống rau cải"
			durationLabel="0:04"
			onReplay={() => {}}
		/>
		<AssistantQuestionBubble
			question="Dạ, em ghi nhận hôm nay mình trồng 1 luống rau cải. Loại cải nào ạ?"
			chips={captureOptions}
			value={speciesChoice}
			onChoose={(next) => (speciesChoice = String(next))}
			onReadAloud={() => {}}
			onSkip={() => {}}
		/>
		<CaptureStatusBanner
			tone="warn"
			message="Bản nháp chưa được lưu"
			detail="Cần xác nhận trước khi ghi vào Trang trại."
			actionLabel="Xem chi tiết"
			onAction={() => {}}
		/>
		<OfflineCaptureQueue
			items={[
				{ id: 'q1', label: 'Ghi âm: Sáng nay cho gà ăn 3 kg cám', kind: 'voice', status: 'pending', detail: 'Chờ mạng để chuyển lời' },
				{ id: 'q2', label: 'Nhật ký tưới cải ngọt', kind: 'log', status: 'failed', detail: 'Lỗi khi đồng bộ' }
			]}
			onRetry={() => {}}
			onDiscard={() => {}}
		/>
		<DraftConfirmationCard
			draft={sampleDraft}
			contextLabel="Vườn nhà cô Lan (Uy Nỗ, Đông Anh)"
			onEdit={() => (editOpen = true)}
			onConfirm={() => (saved = true)}
			onCancel={() => {}}
			onReadAloud={() => {}}
		/>
		<CaptureStatusBanner status="processing" />
		<CaptureStatusBanner status="unclear" onRetry={() => {}} />
		<CaptureStatusBanner status="offline" oncancel={() => {}} onRetry={() => {}} />
		<CaptureConversationDemo />
		{#if saved}
			<CaptureStatusBanner
				tone="safe"
				message="Đã lưu bản nháp mẫu"
				detail="Thao tác này chỉ minh họa trong Design System, chưa ghi vào trang trại thật."
			/>
		{/if}
		<AiProcessingSteps steps={progressSteps} title="Đang phân tích ảnh lá cải" />
		<SuggestedQuestionChips questions={questions} title="Gợi ý câu hỏi" onselect={() => {}} />
		<AiAnswerCard
			data={answerData}
			actions={[{ label: 'Kiểm tra trước khi phun', icon: 'an-toan', onclick: () => {} }]}
			onReadAloud={() => {}}
			onFeedback={() => {}}
		/>
		<ChatHistoryList items={historyItems} searchable onselect={() => {}} />
		<Button variant="tonal-green" size="m" onclick={() => (progressValue = progressValue === 64 ? 90 : 64)}>
			Đổi tiến độ mẫu
		</Button>
	</div>
</section>

{#key lazyAttempt}
	{#await import('./component-gallery-camera.svelte')}
		<section aria-label="Camera, chẩn đoán &amp; đọc nhãn">
			<p class="m-0 type-caption text-ink-2" role="status">Đang tải mẫu camera, chẩn đoán &amp; đọc nhãn…</p>
		</section>
	{:then module}
		{@const GalleryCamera = module.default}
		<GalleryCamera />
	{:catch}
		<InlineBanner
			tone="warn"
			description="Không tải được mẫu camera, chẩn đoán &amp; đọc nhãn."
			actionLabel="Thử lại"
			onAction={() => (lazyAttempt += 1)}
		/>
	{/await}
{/key}

{#key lazyAttempt}
	{#await import('./component-gallery-safety.svelte')}
		<section aria-label="Kiểm tra trước hành động &amp; an toàn thực phẩm">
			<p class="m-0 type-caption text-ink-2" role="status">
				Đang tải mẫu kiểm tra trước hành động &amp; an toàn thực phẩm…
			</p>
		</section>
	{:then module}
		{@const GallerySafety = module.default}
		<GallerySafety />
	{:catch}
		<InlineBanner
			tone="warn"
			description="Không tải được mẫu kiểm tra trước hành động &amp; an toàn thực phẩm."
			actionLabel="Thử lại"
			onAction={() => (lazyAttempt += 1)}
		/>
	{/await}
{/key}

{#key lazyAttempt}
	{#await import('./component-gallery-farm.svelte')}
		<section aria-label="Trang trại, nhật ký, lịch, thời tiết &amp; chăn nuôi gà">
			<p class="m-0 type-caption text-ink-2" role="status">
				Đang tải mẫu trang trại, nhật ký, lịch, thời tiết &amp; chăn nuôi gà…
			</p>
		</section>
	{:then module}
		{@const GalleryFarm = module.default}
		<GalleryFarm />
	{:catch}
		<InlineBanner
			tone="warn"
			description="Không tải được mẫu trang trại, nhật ký, lịch, thời tiết &amp; chăn nuôi gà."
			actionLabel="Thử lại"
			onAction={() => (lazyAttempt += 1)}
		/>
	{/await}
{/key}

{#key lazyAttempt}
	{#await import('./component-gallery-pwa.svelte')}
		<section aria-label="Onboarding, hồ sơ, thông báo &amp; PWA/offline">
			<p class="m-0 type-caption text-ink-2" role="status">
				Đang tải mẫu onboarding, hồ sơ, thông báo &amp; PWA/offline…
			</p>
		</section>
	{:then module}
		{@const GalleryPwa = module.default}
		<GalleryPwa />
	{:catch}
		<InlineBanner
			tone="warn"
			description="Không tải được mẫu onboarding, hồ sơ, thông báo &amp; PWA/offline."
			actionLabel="Thử lại"
			onAction={() => (lazyAttempt += 1)}
		/>
	{/await}
{/key}

<ActionSheet bind:open={actionOpen} title="Chọn hành động mẫu" items={actionItems} onselect={() => {}} />
<ShareSheet
	bind:open={shareOpen}
	title="Chia sẻ hồ sơ mẫu"
	text="Hồ sơ nguồn gốc NomoGreen AI (dữ liệu minh họa)"
	url="https://nomogreen.vn/trace/demo"
/>
	<DraftEditSheet
		bind:open={editOpen}
		title="Sửa loài cây"
		fieldLabel="Loại cải"
		question="Chọn lại loại cải cho bản nháp"
		options={captureOptions}
		value={speciesChoice}
		hasDependents
		onVoice={() => (voiceOpen = true)}
		onchoose={(next) => (speciesChoice = next)}
	/>
<IntentClarifySheet bind:open={clarifyOpen} />
<VoiceCaptureSheet
	bind:open={voiceOpen}
	contextLabel="Vườn nhà cô Lan"
	processing={false}
	errorMessage=""
	asrLow={false}
	onSubmitText={() => {}}
/>
