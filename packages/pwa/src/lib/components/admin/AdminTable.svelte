<script lang="ts">
	import type { Snippet } from 'svelte';
	import AdminButton from './AdminButton.svelte';

	interface Column {
		label: string;
		align?: 'left' | 'right';
	}

	interface Props {
		columns: Column[];
		caption?: string;
		loading?: boolean;
		error?: string;
		onRetry?: () => void;
		empty?: boolean;
		emptyTitle?: string;
		emptyDescription?: string;
		children: Snippet;
	}

	let {
		columns,
		caption,
		loading = false,
		error,
		onRetry,
		empty = false,
		emptyTitle = 'Chưa có dữ liệu',
		emptyDescription,
		children
	}: Props = $props();
</script>

<div class="admin-panel">
	{#if caption}
		<p class="admin-muted" style="margin: 0 0 8px">{caption}</p>
	{/if}
	{#if loading}
		<p class="admin-empty" role="status">Đang tải dữ liệu…</p>
	{:else if error}
		<div class="admin-table-error" role="alert">
			<p style="margin: 0 0 10px">{error}</p>
			{#if onRetry}
				<AdminButton variant="secondary" size="sm" onclick={onRetry}>Thử lại</AdminButton>
			{/if}
		</div>
	{:else if empty}
		<div class="admin-empty" role="status">
			<p style="margin: 0; font-weight: 600; color: var(--admin-text)">{emptyTitle}</p>
			{#if emptyDescription}
				<p style="margin: 4px 0 0">{emptyDescription}</p>
			{/if}
		</div>
	{:else}
		<div class="admin-table-wrap">
			<table class="admin-table">
				<thead>
					<tr>
						{#each columns as column (column.label)}
							<th class={column.align === 'right' ? 'num' : undefined}>{column.label}</th>
						{/each}
					</tr>
				</thead>
				<tbody>
					{@render children()}
				</tbody>
			</table>
		</div>
	{/if}
</div>
