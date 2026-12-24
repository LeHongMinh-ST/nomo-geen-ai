<script lang="ts">
	interface Props {
		label: string;
		tone?: 'draft' | 'warning' | 'success' | 'danger' | 'info';
	}

	let { label, tone = 'draft' }: Props = $props();
</script>

<span class="admin-badge admin-badge-{tone}">{label}</span>
