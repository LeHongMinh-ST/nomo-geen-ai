<script lang="ts">
	interface Props {
		label: string;
		checked?: boolean;
		disabled?: boolean;
		name?: string;
	}

	let {
		label,
		checked = $bindable(false),
		disabled = false,
		name
	}: Props = $props();
</script>

<div class="admin-checkbox-row">
	<label>
		<input type="checkbox" bind:checked {disabled} {name} />
		<span>{label}</span>
	</label>
</div>
