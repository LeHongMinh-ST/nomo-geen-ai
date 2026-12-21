<script lang="ts">
	import { Button, SectionHeader } from '#lib/components';
	import {
		CameraCaptureOverlay,
		DiagnosisResultCard,
		ImageQualityHint,
		LabelEditSheet,
		type LabelProductData,
		LabelResultCard,
		PhotoAnalysisProgress,
		PlantIdentificationCard,
		UnknownProductNotice,
	} from '#lib/features/camera';
	import CameraDiagnosisDemo from './camera-diagnosis-demo.svelte';
	import {
		sampleDiagnosis,
		sampleLabel,
		sampleLabelPreview,
		sampleLabelRestricted,
		sampleLeafPreview,
		sampleLowConfidenceDiagnosis,
		samplePlant,
	} from './camera-samples';
	import LabelReadingDemo from './label-reading-demo.svelte';

	const noop = () => {};

	let editOpen = $state(false);
	let editError = $state('');
	let editValue = $state<LabelProductData>({ ...sampleLabel });

	function openEdit(withError: boolean) {
		editValue = { ...sampleLabel };
		editError = withError ? 'Mạng yếu, chưa lưu được thông tin.' : '';
		editOpen = true;
	}
</script>

<section class="flex flex-col gap-4">
	<SectionHeader title="Camera, chẩn đoán &amp; đọc nhãn" />
	<p class="m-0 type-caption text-ink-2">
		Component nhóm 3 trong <code class="font-mono text-12">features/camera</code>: camera dẫn hướng, xem lại
		chất lượng ảnh, tiến trình phân tích, kết quả chẩn đoán IPM, nhận diện cây và đọc nhãn vật tư. Bật “Chữ
		lớn ×1,15” ở đầu trang để kiểm tra tràn chữ.
	</p>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-surface-tint p-4">
		<CameraDiagnosisDemo />
		<LabelReadingDemo />
	</div>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">CameraCaptureOverlay — các chế độ &amp; trạng thái</h3>
		<CameraCaptureOverlay
			mode="diagnosis"
			permission="ready"
			previewUrl={sampleLeafPreview}
			onCapture={noop}
			onGallery={noop}
			onToggleFlash={noop}
		/>
		<CameraCaptureOverlay
			mode="label"
			permission="ready"
			previewUrl={sampleLabelPreview}
			detectedRegions={3}
			onCapture={noop}
			onGallery={noop}
		/>
		<CameraCaptureOverlay permission="denied" onRetry={noop} onGallery={noop} />
		<CameraCaptureOverlay
			permission="error"
			errorMessage="Thiết bị chưa hỗ trợ camera."
			onRetry={noop}
			onGallery={noop}
		/>
		<CameraCaptureOverlay permission="idle" onRequestPermission={noop} onGallery={noop} />
		<CameraCaptureOverlay permission="ready" disabled previewUrl={sampleLeafPreview} />
	</div>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">ImageQualityHint &amp; PhotoAnalysisProgress</h3>
		<ImageQualityHint
			previewUrl={sampleLeafPreview}
			previewAlt="Ảnh lá cải bị mờ"
			issues={['blurry', 'dark', 'far']}
			onRetake={noop}
			onConfirm={noop}
			onGallery={noop}
		/>
		<ImageQualityHint checking />
		<ImageQualityHint error="Không đọc được tệp ảnh." onRetake={noop} />
		<PhotoAnalysisProgress activeStep={1} previewUrl={sampleLeafPreview} onCancel={noop} />
		<PhotoAnalysisProgress
			offline
			previewUrl={sampleLeafPreview}
			onQueueOffline={noop}
			onRetry={noop}
			onCancel={noop}
		/>
		<PhotoAnalysisProgress queued onUndoQueue={noop} />
	</div>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">DiagnosisResultCard · PossibilityList · IpmPlanList</h3>
		<DiagnosisResultCard
			result={sampleDiagnosis}
			onCheckBeforeSpray={noop}
			onSaveLog={noop}
			onAskExpert={noop}
			onRetake={noop}
		/>
		<DiagnosisResultCard
			result={sampleLowConfidenceDiagnosis}
			saved
			onUndo={noop}
			onCheckBeforeSpray={noop}
		/>
		<DiagnosisResultCard loading />
	</div>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">PlantIdentificationCard</h3>
		<PlantIdentificationCard
			result={samplePlant}
			onAddToFarm={noop}
			onRetake={noop}
		/>
		<PlantIdentificationCard result={samplePlant} added onUndoAdd={noop} />
	</div>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">LabelResultCard · LabelFactRow · LabelEditSheet</h3>
		<LabelResultCard
			result={sampleLabel}
			onEdit={() => openEdit(false)}
			onCheckBeforeSpray={noop}
			onRetake={noop}
			onReadAloud={noop}
		/>
		<LabelResultCard
			result={sampleLabelRestricted}
			onEdit={() => openEdit(true)}
			onCheckBeforeSpray={noop}
			onRetake={noop}
		/>
		<div class="flex flex-wrap gap-2">
			<Button variant="tonal-blue" size="m" onclick={() => openEdit(false)}>
				Mở LabelEditSheet
			</Button>
			<Button variant="tonal-green" size="m" onclick={() => openEdit(true)}>
				Mở sheet trạng thái lỗi
			</Button>
		</div>
		<div class="flex flex-col gap-2">
			<span class="text-15 font-semibold text-ink">UnknownProductNotice — 3 biến thể</span>
			<UnknownProductNotice variant="unclear" />
			<UnknownProductNotice variant="low-confidence" />
		</div>
	</div>

	<div class="flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">Lỗi, disabled &amp; loading (nhóm 3)</h3>
		<DiagnosisResultCard error="Mạng yếu, chưa tải được kết quả chẩn đoán." onRetry={noop} />
		<PlantIdentificationCard error="Không gửi được ảnh lên máy chủ." onRetry={noop} onRetake={noop} />
		<LabelResultCard error="Ảnh nhãn quá mờ." onRetry={noop} onRetake={noop} disabled />
		<ImageQualityHint disabled previewUrl={sampleLeafPreview} issues={['blurry']} onRetake={noop} />
	</div>
</section>

<LabelEditSheet
	bind:open={editOpen}
	value={editValue}
	error={editError || undefined}
	onSave={(next) => {
		editValue = next;
		editOpen = false;
	}}
	oncancel={() => {
		editOpen = false;
	}}
/>
