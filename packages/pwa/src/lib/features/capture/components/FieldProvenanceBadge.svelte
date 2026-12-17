<script lang="ts">
	import { cn } from '#lib/utils/cn';
	import type { ProvenanceSource, ProvenanceStatus } from '../types';

	interface Props {
		source?: ProvenanceSource;
		status?: ProvenanceStatus;
		class?: string;
	}

	let { source, status, class: className = '' }: Props = $props();

	const sourceLabels: Record<ProvenanceSource, string> = {
		user_voice: 'Giọng nói',
		user_chip: 'Đã chọn',
		user_text: 'Gõ tay',
		photo_ocr: 'Ảnh / nhãn',
		context: 'Ngữ cảnh',
		default: 'Mặc định',
		user_skip: 'Để sau',
		gps: 'Vị trí'
	};

	const statusLabels: Partial<Record<ProvenanceStatus, string>> = {
		approx: '~ Ước tính',
		deferred: 'Để sau',
		missing: '? Còn thiếu',
		unverified: 'Chưa xác minh',
		rejected: 'Đã bỏ',
		unknown: 'Chưa rõ'
	};

	const statusTone = $derived(
		status === 'missing' || status === 'unverified'
			? 'bg-orange-50 text-orange-ink-2'
			: status === 'deferred'
				? 'bg-surface-fill text-ink-2'
				: 'bg-mint-50 text-green-700'
	);
</script>

<span class={cn('inline-flex flex-wrap items-center gap-1', className)}>
	{#if status && statusLabels[status]}
		<span class={cn('rounded-md px-2 py-0.5 text-12 font-medium', statusTone)}>
			{statusLabels[status]}
		</span>
	{/if}
	{#if source && !(source === 'user_skip' && status === 'deferred')}
		<span class="rounded-md bg-surface-fill px-2 py-0.5 text-12 text-ink-2">
			{sourceLabels[source]}
		</span>
	{/if}
</span>
