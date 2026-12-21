<script lang="ts">
	import { Button, InlineBanner } from '#lib/components';
	import {
		CameraCaptureOverlay,
		ImageQualityHint,
		LabelEditSheet,
		type LabelProductData,
		LabelResultCard,
		PhotoAnalysisProgress,
	} from '#lib/features/camera';
	import { sampleLabel, sampleLabelPreview } from './camera-samples';

	type Step = 'intro' | 'camera' | 'review' | 'analyzing' | 'result';

	let step = $state<Step>('intro');
	let editOpen = $state(false);
	let restricted = $state(false);
	let labelResult = $state<LabelProductData>({ ...sampleLabel });
	let actionMessage = $state('');

	const shownResult = $derived(
		restricted
			? { ...labelResult, ocrConfidence: 32, legible: false, catalogMatched: false }
			: labelResult
	);

	function start() {
		step = 'camera';
		actionMessage = '';
	}

	function reset() {
		step = 'intro';
		editOpen = false;
		restricted = false;
		labelResult = { ...sampleLabel };
		actionMessage = '';
	}

	function saveEdit(next: LabelProductData) {
		labelResult = next;
		restricted = false;
		editOpen = false;
	}
</script>

<section
	aria-labelledby="label-reading-demo-title"
	class="flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4"
>
	<div class="flex flex-col gap-1">
		<h2 id="label-reading-demo-title" class="type-section m-0 text-ink">Đọc nhãn vật tư mẫu</h2>
		<p class="m-0 type-caption text-ink-2">
			Chụp 3 vùng chữ → kết quả đọc nhãn → sửa tay. Không đọc rõ hoặc không có CSDL thì tối đa mức B.
		</p>
	</div>

	{#if step === 'intro'}
		<Button variant="primary" size="l" full onclick={start}>Bắt đầu chụp nhãn mẫu</Button>
	{:else if step === 'camera'}
		<CameraCaptureOverlay
			mode="label"
			permission="ready"
			detectedRegions={3}
			previewUrl={sampleLabelPreview}
			onCapture={() => (step = 'review')}
			onGallery={() => (step = 'review')}
			onClose={reset}
		/>
	{:else if step === 'review'}
		<ImageQualityHint
			previewUrl={sampleLabelPreview}
			previewAlt="Ảnh nhãn vật tư vừa chụp"
			issues={[]}
			onRetake={() => (step = 'camera')}
			onConfirm={() => (step = 'analyzing')}
		/>
	{:else if step === 'analyzing'}
		<PhotoAnalysisProgress
			activeStep={2}
			previewUrl={sampleLabelPreview}
			previewAlt="Nhãn vật tư đang phân tích"
			onCancel={reset}
		/>
		<Button variant="primary" size="l" full onclick={() => (step = 'result')}>
			Xem kết quả đọc nhãn
		</Button>
	{:else}
		<LabelResultCard
			result={shownResult}
			onEdit={() => (editOpen = true)}
			onCheckBeforeSpray={() =>
				(actionMessage = restricted
					? 'Nhãn chưa đủ dữ liệu: kết quả kiểm tra tối đa mức B, không kết luận A.'
					: 'Đã chọn kiểm tra trước khi phun. Kết luận A/B/C do Rule Engine quyết định ở nhóm 4.')}
			onRetake={() => (step = 'camera')}
			onReadAloud={() => (actionMessage = 'Đang đọc kết quả nhãn (mẫu Design System).')}
		/>
		{#if actionMessage}
			<InlineBanner tone={restricted ? 'warn' : 'info'} description={actionMessage} />
		{/if}
		<Button variant="tonal-blue" size="m" full onclick={() => (restricted = !restricted)}>
			{restricted ? 'Khôi phục nhãn đọc rõ' : 'Thử nhãn không đọc rõ / không có CSDL'}
		</Button>
		<Button variant="tonal-green" size="m" full onclick={reset}>Làm lại mẫu đọc nhãn</Button>
	{/if}
</section>

<LabelEditSheet
	bind:open={editOpen}
	value={labelResult}
	onSave={saveEdit}
	oncancel={() => (actionMessage = 'Đã hủy sửa nhãn.')}
/>
