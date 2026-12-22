<script lang="ts">
	import { Button } from '#lib/components';
	import {
		AssistantQuestionBubble,
		type CaptureChoice,
		CaptureStatusBanner,
		DraftConfirmationCard,
		DraftEditSheet,
		type EntityDraft,
		UserTranscriptBubble
	} from '#lib/features/capture';

	type Step = 'intro' | 'question' | 'draft' | 'saved';

	const speciesChoices: CaptureChoice[] = [
		{ value: 'cai_ngot', label: 'Cải ngọt' },
		{ value: 'cai_xanh', label: 'Cải xanh' },
		{ value: 'cai_be', label: 'Cải bẹ' }
	];

	const contextLabel = 'Vườn nhà cô Lan (Uy Nỗ, Đông Anh)';

	let step = $state<Step>('intro');
	let selected = $state('');
	let speciesLabel = $state('');
	let draft = $state<EntityDraft | null>(null);
	let editOpen = $state(false);

	function buildDraft(speciesId: string, label: string): EntityDraft {
		return {
			draft_version: 2,
			intent: 'create_crop_planting',
			schema_version: 'crop_planting@1',
			bundle: [
				{
					entity_type: 'SITE',
					operation: 'create',
					payload: { type: 'luong', name: 'Luống rau cải' }
				},
				{
					entity_type: 'PRODUCTION_UNIT',
					operation: 'create',
					payload: { domain: 'CROP', species_id: speciesId, variety: null }
				},
				{
					entity_type: 'EVENT_LOG',
					operation: 'create',
					payload: { event_type: 'planting', date: '2026-12-17', time_precision: 'day' }
				}
			],
			field_provenance: [
				{ path: 'bundle[0].payload.type', value: 'luong', source: 'user_voice', raw: '1 luống', status: 'confirmed' },
				{ path: 'bundle[0].payload.name', value: 'Luống rau cải', source: 'user_voice', raw: 'rau cải', status: 'confirmed' },
				{ path: 'bundle[1].payload.species_id', value: speciesId, source: 'user_chip', raw: label, status: 'confirmed' },
				{ path: 'bundle[1].payload.variety', value: null, source: 'user_skip', status: 'deferred' },
				{ path: 'bundle[2].payload.event_type', value: 'planting', source: 'user_voice', raw: 'vừa trồng', status: 'confirmed' },
				{ path: 'bundle[2].payload.date', value: '2026-12-17', source: 'context', raw: 'hôm nay', status: 'confirmed' }
			],
			missing_required: [],
			missing_recommended: ['area_m2', 'plant_count'],
			warnings: [],
			requires_confirmation: true,
			species_status: 'VERIFIED',
			schedule_preview: [
				{ label: 'Tưới nước', date: '18/12/2026 07:00' },
				{ label: 'Bón phân hữu cơ', date: '22/12/2026' }
			]
		};
	}

	function start() {
		step = 'question';
		selected = '';
		speciesLabel = '';
		draft = null;
	}

	function choose(value: string | string[]) {
		const id = String(value);
		const option = speciesChoices.find((item) => item.value === id);
		if (!option) return;
		selected = id;
		speciesLabel = option.label;
		draft = buildDraft(id, option.label);
		step = 'draft';
	}

	function chooseEdited(value: string) {
		const option = speciesChoices.find(
			(item) => item.value === value || item.label.toLowerCase() === value.toLowerCase()
		);
		selected = option?.value ?? 'khac';
		speciesLabel = option?.label ?? value;
		draft = buildDraft(selected, speciesLabel);
		step = 'draft';
	}

	function reset() {
		step = 'intro';
		selected = '';
		speciesLabel = '';
		draft = null;
	}
</script>

<section
	aria-labelledby="capture-flow-demo-title"
	class="flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4"
>
	<div class="flex flex-col gap-1">
		<h2 id="capture-flow-demo-title" class="type-section m-0 text-ink">Hội thoại 0-text mẫu</h2>
		<p class="m-0 type-caption text-ink-2">
			Câu nói → hỏi thiếu slot → thẻ xác nhận → lưu. Không tự lưu trước khi bạn bấm “Đúng, lưu”.
		</p>
	</div>

	{#if step === 'intro'}
		<Button variant="primary" size="l" full onclick={start}>Bắt đầu câu nói mẫu</Button>
	{:else}
		<UserTranscriptBubble
			text="Hôm nay tôi vừa trồng 1 luống rau cải"
			durationLabel="0:04"
			onReplay={() => {}}
		/>
		{#if step === 'question'}
			<CaptureStatusBanner status="transcribed" />
			<AssistantQuestionBubble
				question="Loại cải nào ạ?"
				chips={speciesChoices}
				value={selected}
				onChoose={choose}
				onReadAloud={() => {}}
				onSkip={() => {}}
			/>
		{:else if draft}
			<DraftConfirmationCard
				{draft}
				{contextLabel}
				onEdit={() => (editOpen = true)}
				onConfirm={() => (step = 'saved')}
				onCancel={reset}
				onReadAloud={() => {}}
			/>
		{/if}
		{#if step === 'saved'}
			<CaptureStatusBanner
				status="saved"
				onViewSchedule={() => {}}
				onUndo={() => (step = 'draft')}
			/>
		{/if}
	{/if}
</section>

<DraftEditSheet
	bind:open={editOpen}
	title="Sửa loại cải"
	fieldLabel="Loại cải"
	question="Chọn lại loại cải cho bản nháp"
	options={speciesChoices}
	value={selected}
	hasDependents
	onchoose={chooseEdited}
	onVoice={() => {}}
/>
