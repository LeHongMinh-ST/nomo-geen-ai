<script lang="ts">
	import AdminButton from '#lib/components/admin/AdminButton.svelte';
	import { adminCopy } from '../constants';

	interface Props {
		page: number;
		total: number;
		limit: number;
		loading?: boolean;
		onPageChange: (page: number) => void;
	}

	let { page, total, limit, loading = false, onPageChange }: Props = $props();

	const totalPages = $derived(Math.max(1, Math.ceil(total / limit)));
	const pages = $derived.by((): Array<number | 'gap-start' | 'gap-end'> => {
		if (totalPages <= 7) {
			return Array.from({ length: totalPages }, (_, index) => index + 1);
		}
		const start = Math.max(2, Math.min(page - 2, totalPages - 5));
		const window = Array.from({ length: 5 }, (_, index) => start + index);
		return [
			1,
			...(start > 2 ? (['gap-start'] as const) : []),
			...window,
			...(start + 4 < totalPages - 1 ? (['gap-end'] as const) : []),
			totalPages
		];
	});

	function change(next: number): void {
		if (loading || next === page || next < 1 || next > totalPages) return;
		onPageChange(next);
	}
</script>

<div class="admin-pagination">
	<span>{adminCopy.common.page(page, totalPages)} · {total} mục</span>
	<div class="admin-pagination-controls">
		<AdminButton
			variant="secondary"
			size="sm"
			disabled={page <= 1 || loading}
			onclick={() => change(page - 1)}
		>
			{adminCopy.common.previous}
		</AdminButton>
		<nav class="admin-pages" aria-label="Chọn trang">
			{#each pages as item, index (typeof item === 'number' ? item : `${item}-${index}`)}
				{#if typeof item === 'number'}
					<AdminButton
						variant={item === page ? 'primary' : 'secondary'}
						size="sm"
						disabled={loading}
						aria-current={item === page ? 'page' : undefined}
						onclick={() => change(item)}
					>
						{item}
					</AdminButton>
				{:else}
					<span class="admin-page-gap" aria-hidden="true">…</span>
				{/if}
			{/each}
		</nav>
		<AdminButton
			variant="secondary"
			size="sm"
			disabled={page >= totalPages || loading}
			onclick={() => change(page + 1)}
		>
			{adminCopy.common.next}
		</AdminButton>
	</div>
</div>
