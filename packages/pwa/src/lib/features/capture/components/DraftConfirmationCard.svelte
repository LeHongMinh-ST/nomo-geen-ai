<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import { formatDraftRows } from '../draft-display';
	import type { EntityDraft } from '../types';
	import DraftEntityRow from './DraftEntityRow.svelte';
	import DraftSchedulePreview from './DraftSchedulePreview.svelte';

	interface Props {
		draft: EntityDraft;
		contextLabel: string;
		title?: string;
		loading?: boolean;
		disabled?: boolean;
		error?: string;
		confirmLabel?: string;
		editLabel?: string;
		cancelLabel?: string;
		onConfirm?: () => void;
		onEdit?: (bundleIndex: number) => void;
		onCancel?: () => void;
		onReadAloud?: () => void;
		class?: string;
	}

	let {
		draft,
		contextLabel,
		title = 'Em sẽ lưu',
		loading = false,
		disabled = false,
		error,
		confirmLabel = 'Đúng, lưu',
		editLabel = 'Sửa',
		cancelLabel = 'Hủy',
		onConfirm,
		onEdit,
		onCancel,
		onReadAloud,
		class: className = ''
	}: Props = $props();

	const rows = $derived(formatDraftRows(draft));
	const unverified = $derived(draft.species_status === 'UNVERIFIED');
	const warnings = $derived(draft.warnings ?? []);
	const busy = $derived(loading || disabled);
</script>

<article class={`overflow-hidden rounded-card border-[1.5px] border-card-border bg-white text-ink ${className}`}>
	<header class="flex items-start gap-3 border-b border-line-soft bg-mint-50 p-4">
		<span class="flex size-11 shrink-0 items-center justify-center rounded-pill bg-white text-green-700 shadow-inset-ring">
			<Icon name="chat" size={22} strokeWidth={1.75} />
		</span>
		<div class="flex min-w-0 flex-1 flex-col gap-1">
			<h2 class="type-card-title m-0 text-ink">{title}</h2>
			<p class="m-0 type-caption text-ink-2">{contextLabel}</p>
			{#if draft.draft_version !== undefined}
				<span class="type-caption text-ink-2">Bản nháp v{draft.draft_version}</span>
			{/if}
		</div>
		{#if onReadAloud}
			<button
				type="button"
				class="flex min-h-11 shrink-0 items-center gap-1 rounded-pill border border-mint-200 bg-white px-3 text-13 font-medium text-green-700 active:bg-mint-100"
				onclick={onReadAloud}
			>
				<Icon name="giong-noi" size={16} strokeWidth={1.75} />
				Nghe đọc
			</button>
		{/if}
	</header>

	<div class="flex flex-col gap-3 p-4">
		{#if rows.length}
			<div class="flex flex-col gap-2">
				{#each rows as row (row.key)}
					<DraftEntityRow {row} editable={Boolean(onEdit) && !busy} onedit={onEdit} />
				{/each}
			</div>
		{:else}
			<p class="m-0 type-body text-ink-2">Chưa có nội dung để lưu.</p>
		{/if}

		{#if draft.schedule_preview?.length}
			<div class="rounded-block border border-line-soft bg-surface-tint p-3">
				<DraftSchedulePreview items={draft.schedule_preview} />
			</div>
		{:else}
			<DraftSchedulePreview items={[]} />
		{/if}

		{#if unverified}
			<InlineBanner
				tone="warn"
				title="Loài chưa được xác minh"
				description="Chưa có quy trình và khuyến nghị hóa chất cho loại này. Cô có thể hỏi khuyến nông hoặc chuyên gia."
			/>
		{/if}
		{#each warnings as warning (warning)}
			<InlineBanner tone="warn" description={warning} />
		{/each}
		{#if draft.missing_required?.length}
			<InlineBanner
				tone="warn"
				title="Còn thiếu thông tin bắt buộc"
				description={draft.missing_required.join(', ')}
			/>
		{/if}
		{#if error}
			<InlineBanner tone="danger" title="Chưa thể lưu" description={error} />
		{/if}

		<div class="flex flex-col gap-2.5 pt-1">
			<Button variant="primary" size="l" full loading={loading} disabled={busy} onclick={onConfirm}>
				{loading ? 'Đang lưu…' : confirmLabel}
			</Button>
			<div class="grid grid-cols-2 gap-2.5">
				<Button variant="tonal-green" size="m" full disabled={busy} onclick={() => onEdit?.(0)}>
					{editLabel}
				</Button>
				<Button variant="tonal-green" size="m" full disabled={busy} onclick={onCancel}>
					{cancelLabel}
				</Button>
			</div>
		</div>
	</div>
</article>
