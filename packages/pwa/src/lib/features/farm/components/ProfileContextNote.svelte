<script lang="ts">
	interface Props {
		label?: string;
	}

	let { label }: Props = $props();
</script>

{#if label}
	<p style="margin: 10px 0 0; font-size: 13px; color: #5F6F66">
		Theo: <b style="font-weight: 600; color: #10261A">{label}</b>
	</p>
{/if}
