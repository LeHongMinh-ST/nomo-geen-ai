<script lang="ts">
	interface Props {
		label?: string;
		value?: string;
		rows?: number;
		placeholder?: string;
		hint?: string;
		error?: string;
		required?: boolean;
		disabled?: boolean;
		id?: string;
	}

	const uid = $props.id();
	let {
		label,
		value = $bindable(''),
		rows = 3,
		placeholder,
		hint,
		error,
		required,
		disabled,
		id = uid
	}: Props = $props();
</script>

<div class="admin-field">
	{#if label}
		<label class="admin-field-label" for={id}>
			{label}
			{#if required}<span aria-hidden="true"> *</span>{/if}
		</label>
	{/if}
	<textarea
		{id}
		class="admin-textarea{error ? ' is-error' : ''}"
		bind:value
		{rows}
		{placeholder}
		{required}
		{disabled}
		aria-invalid={error ? 'true' : undefined}
	></textarea>
	{#if error}
		<span class="admin-error-text" role="alert">{error}</span>
	{:else if hint}
		<span class="admin-hint">{hint}</span>
	{/if}
</div>
