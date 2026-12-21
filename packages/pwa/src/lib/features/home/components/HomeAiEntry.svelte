<script lang="ts">
	import { Button, TextField } from '#lib/components';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { homeCopy } from '../constants';
	import { parseScanField, type ScanField, setScanField } from '../scan-mode.svelte';

	const fieldLabels: Record<ScanField, string> = {
		crop: 'Trồng trọt',
		livestock: 'Chăn nuôi',
		aquaculture: 'Thủy sản',
	};
	const fieldOptions: Array<{ value: ScanField; label: string }> = [
		{ value: 'crop', label: fieldLabels.crop },
		{ value: 'livestock', label: fieldLabels.livestock },
		{ value: 'aquaculture', label: fieldLabels.aquaculture },
	];
	let field = $state<ScanField>(
		parseScanField(page.url.searchParams.get('field')) ??
			parseScanField(page.url.searchParams.get('scan')) ??
			'crop',
	);
	let question = $state('');

	function chooseField(next: ScanField): void {
		field = next;
		setScanField(next);
	}

	function submitQuestion(): void {
		const text = question.trim();
		if (!text) return;
		question = '';
		setScanField(field);
		void goto(`/voice?q=${encodeURIComponent(text)}&field=${encodeURIComponent(field)}`);
	}

	function openVoice(): void {
		setScanField(field);
		void goto(`/voice?field=${encodeURIComponent(field)}`);
	}

	function openScan(): void {
		setScanField(field);
		void goto(`/diagnosis?field=${encodeURIComponent(field)}`);
	}

	function openConversationHistory(): void {
		setScanField(field);
		void goto(`/voice?history=1&field=${encodeURIComponent(field)}`);
	}

	function openDiagnosisHistory(): void {
		setScanField(field);
		void goto(`/diagnosis?view=history&field=${encodeURIComponent(field)}`);
	}
</script>

<section
	class="flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4"
	aria-label="Hỏi đáp AI"
>
	<header class="flex flex-col gap-1">
		<h2 class="type-section m-0 text-ink">{homeCopy.aiTitle}</h2>
		<p class="m-0 type-caption text-ink-2">{homeCopy.aiSubtitle}</p>
	</header>

	<div class="flex flex-col gap-2">
		<span class="type-caption font-medium text-ink-2">Lĩnh vực sản xuất</span>
		<fieldset
			class="m-0 flex flex-wrap gap-2 border-0 p-0"
			aria-label="Chọn lĩnh vực sản xuất"
		>
			{#each fieldOptions as option (option.value)}
				<button
					type="button"
					class="ng-btn inline-flex min-h-11 items-center rounded-pill border px-4 text-15 font-medium {field ===
					option.value
						? 'border-green-600 bg-mint-100 text-green-700'
						: 'border-card-border bg-white text-ink-2'}"
					aria-pressed={field === option.value}
					onclick={() => chooseField(option.value)}
				>
					{option.label}
				</button>
			{/each}
		</fieldset>
	</div>

	<form class="flex flex-col gap-2" onsubmit={(event) => { event.preventDefault(); submitQuestion(); }}>
		<TextField
			label={homeCopy.aiInputLabel}
			bind:value={question}
			placeholder={homeCopy.aiInputPlaceholder}
			enterkeyhint="send"
		/>
		<div class="flex flex-wrap gap-2">
			<Button type="submit" variant="primary" size="m" disabled={!question.trim()}>
				{homeCopy.aiSubmit}
			</Button>
			<Button variant="tonal-green" size="m" onclick={openVoice}>
				{homeCopy.aiMic}
			</Button>
			<Button variant="tonal-blue" size="m" onclick={openScan}>
				Quét ảnh
			</Button>
		</div>
	</form>

	<div class="flex flex-wrap gap-2 border-t border-line-soft pt-3">
		<Button variant="tonal-green" size="m" onclick={openConversationHistory}>
			{homeCopy.aiHistory}
		</Button>
		<Button variant="tonal-green" size="m" onclick={openDiagnosisHistory}>
			Lịch sử chẩn đoán
		</Button>
	</div>
</section>
