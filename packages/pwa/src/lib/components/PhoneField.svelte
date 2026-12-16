<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import TextField from './TextField.svelte';

	interface Props {
		value?: string;
		label?: string;
		hint?: string;
		error?: string;
		placeholder?: string;
		required?: boolean;
		disabled?: boolean;
		autocomplete?: HTMLInputAttributes['autocomplete'];
		class?: string;
	}

	let {
		value = $bindable(''),
		label = 'Số điện thoại',
		hint,
		error,
		placeholder = '912 345 678',
		required = false,
		disabled = false,
		autocomplete = 'tel-national',
		class: className = ''
	}: Props = $props();
</script>

<TextField
	bind:value
	{label}
	{hint}
	{error}
	{placeholder}
	{required}
	{disabled}
	{autocomplete}
	prefix="+84"
	type="tel"
	inputmode="tel"
	maxlength={12}
	class={className}
/>
