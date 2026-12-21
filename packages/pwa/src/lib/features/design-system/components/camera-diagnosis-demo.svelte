<script lang="ts">
	import { Button, InlineBanner } from '#lib/components';
	import {
		CameraCaptureOverlay,
		DiagnosisResultCard,
		ImageQualityHint,
		PhotoAnalysisProgress,
	} from '#lib/features/camera';
	import { sampleDiagnosis, sampleLeafPreview } from './camera-samples';

	type Step = 'intro' | 'camera' | 'review' | 'analyzing' | 'result';

	let step = $state<Step>('intro');
	let saved = $state(false);
	let actionMessage = $state('');

	const result = $derived({
		...sampleDiagnosis,
		imageUrl: sampleLeafPreview
	});

	function start() {
		step = 'camera';
		saved = false;
		actionMessage = '';
	}

	function reset() {
		step = 'intro';
		saved = false;
		actionMessage = '';
	}
</script>

<section
	aria-labelledby="camera-diagnosis-demo-title"
	class="flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4"
>
	<div class="flex flex-col gap-1">
		<h2 id="camera-diagnosis-demo-title" class="type-section m-0 text-ink">
			Chẩn đoán ảnh mẫu
		</h2>
		<p class="m-0 type-caption text-ink-2">
			Chụp ảnh → xem lại chất lượng ảnh → phân tích → kết quả IPM. Không kết luận thay Rule Engine.
		</p>
	</div>

	{#if step === 'intro'}
		<Button variant="primary" size="l" full onclick={start}>Bắt đầu chụp ảnh mẫu</Button>
	{:else if step === 'camera'}
		<CameraCaptureOverlay
			mode="diagnosis"
			permission="ready"
			previewUrl={sampleLeafPreview}
			onCapture={() => (step = 'review')}
			onGallery={() => (step = 'review')}
			onClose={reset}
		/>
	{:else if step === 'review'}
		<ImageQualityHint
			previewUrl={sampleLeafPreview}
			previewAlt="Ảnh lá cải vừa chụp"
			issues={[]}
			onRetake={() => (step = 'camera')}
			onConfirm={() => (step = 'analyzing')}
		/>
	{:else if step === 'analyzing'}
		<PhotoAnalysisProgress
			activeStep={1}
			previewUrl={sampleLeafPreview}
			previewAlt="Lá cải đang phân tích"
			onCancel={reset}
		/>
		<Button variant="primary" size="l" full onclick={() => (step = 'result')}>
			Xem kết quả mẫu
		</Button>
	{:else}
		<DiagnosisResultCard
			result={result}
			saved={saved}
			onCheckBeforeSpray={() => (actionMessage = 'Đã chọn kiểm tra trước khi phun. Kết luận A/B/C do Rule Engine quyết định ở nhóm 4.')}
			onSaveLog={() => (saved = true)}
			onUndo={() => (saved = false)}
			onAskExpert={() => (actionMessage = 'Đã mở gợi ý hỏi chuyên gia (mẫu Design System).')}
			onRetake={() => (step = 'camera')}
		/>
		{#if actionMessage}
			<InlineBanner tone="info" description={actionMessage} />
		{/if}
		<Button variant="tonal-green" size="m" full onclick={reset}>Làm lại mẫu chẩn đoán</Button>
	{/if}
</section>
