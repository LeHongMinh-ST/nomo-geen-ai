<script lang="ts">
	interface Option {
		value: string;
		label: string;
	}

	interface Props {
		label?: string;
		value?: string;
		options: Option[];
		hint?: string;
		error?: string;
		required?: boolean;
		disabled?: boolean;
		id?: string;
		onchange?: (event: Event & { currentTarget: HTMLSelectElement }) => void;
	}

	const uid = $props.id();
	let {
		label,
		value = $bindable(''),
		options,
		hint,
		error,
		required,
		disabled,
		id = uid,
		onchange
	}: Props = $props();
</script>

<div class="admin-field">
	{#if label}
		<label class="admin-field-label" for={id}>
			{label}
			{#if required}<span aria-hidden="true"> *</span>{/if}
		</label>
	{/if}
	<select
		{id}
		class="admin-select{error ? ' is-error' : ''}"
		bind:value
		{required}
		{disabled}
		aria-invalid={error ? 'true' : undefined}
		{onchange}
	>
		{#each options as option (option.value)}
			<option value={option.value}>{option.label}</option>
		{/each}
	</select>
	{#if error}
		<span class="admin-error-text" role="alert">{error}</span>
	{:else if hint}
		<span class="admin-hint">{hint}</span>
	{/if}
</div>
