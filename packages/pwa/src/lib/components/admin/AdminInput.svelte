<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLInputAttributes, 'value' | 'id' | 'class'> {
		label?: string;
		value?: string;
		hint?: string;
		error?: string;
		id?: string;
	}

	const uid = $props.id();
	let {
		label,
		value = $bindable(''),
		hint,
		error,
		id = uid,
		required,
		...rest
	}: Props = $props();
</script>

<div class="admin-field">
	{#if label}
		<label class="admin-field-label" for={id}>
			{label}
			{#if required}<span aria-hidden="true"> *</span>{/if}
		</label>
	{/if}
	<input
		{id}
		class="admin-input{error ? ' is-error' : ''}"
		bind:value
		{required}
		aria-invalid={error ? 'true' : undefined}
		aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
		{...rest}
	/>
	{#if error}
		<span id={`${id}-error`} class="admin-error-text" role="alert">{error}</span>
	{:else if hint}
		<span id={`${id}-hint`} class="admin-hint">{hint}</span>
	{/if}
</div>
