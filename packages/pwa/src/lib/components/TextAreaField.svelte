<script lang="ts">
	import type { HTMLTextareaAttributes } from 'svelte/elements';
	import { cn } from '#lib/utils/cn';
	import FormField from './FormField.svelte';

	interface Props extends Omit<HTMLTextareaAttributes, 'value' | 'id' | 'class' | 'children' | 'required'> {
		label: string;
		value?: string;
		hint?: string;
		error?: string;
		id?: string;
		required?: boolean;
		class?: string;
		textareaClass?: string;
	}

	const uid = $props.id();
	let {
		label,
		value = $bindable(''),
		hint,
		error,
		id = uid,
		class: className = '',
		textareaClass = '',
		required,
		...rest
	}: Props = $props();
</script>

<FormField {label} for={id} {hint} {error} {required} class={className}>
	{#snippet children()}
		<textarea
			{id}
			bind:value
			required={required}
			aria-invalid={error ? 'true' : undefined}
			class={cn(
				'min-h-24 w-full resize-y rounded-input border-[1.5px] bg-white px-4 py-3 text-16 leading-6 text-ink outline-none transition-colors placeholder:text-ink-placeholder focus-visible:border-green-action',
				error ? 'border-red-500' : 'border-card-border',
				textareaClass
			)}
			{...rest}
		></textarea>
	{/snippet}
</FormField>
