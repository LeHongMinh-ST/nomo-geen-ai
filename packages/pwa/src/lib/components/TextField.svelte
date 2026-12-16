<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { cn } from '#lib/utils/cn';
	import Icon from './Icon.svelte';
	import type { IconName } from '#lib/icons/paths';

	interface Props extends Omit<HTMLInputAttributes, 'value' | 'id' | 'class'> {
		label: string;
		value?: string;
		hint?: string;
		error?: string;
		id?: string;
		prefix?: string;
		icon?: IconName;
		class?: string;
	}

	const uid = $props.id();
	let {
		label,
		value = $bindable(''),
		hint,
		error,
		id = uid,
		prefix,
		icon,
		class: className = '',
		required,
		...rest
	}: Props = $props();

	const describedBy = $derived(error ? `${id}-error` : hint ? `${id}-hint` : undefined);
</script>

<div class={cn('flex flex-col gap-1.5', className)}>
	<label for={id} class="text-15 font-medium text-ink">
		{label}
		{#if required}<span class="text-red-ink" aria-hidden="true">*</span>{/if}
	</label>
	<div
		class={cn(
			'flex h-[52px] items-center rounded-input border-[1.5px] bg-white px-4 transition-colors focus-within:border-green-action has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-blue-600',
			error ? 'border-red-500' : 'border-card-border'
		)}
	>
		{#if prefix}
			<span class="mr-2 shrink-0 text-18 font-medium text-ink">{prefix}</span>
			<span class="mr-2 h-6 w-px shrink-0 bg-line" aria-hidden="true"></span>
		{/if}
		<input
			{id}
			bind:value
			required={required}
			aria-invalid={error ? 'true' : undefined}
			aria-describedby={describedBy}
			class="min-w-0 flex-1 bg-transparent type-body-l text-ink outline-none placeholder:text-ink-placeholder"
			{...rest}
		/>
		{#if icon}
			<Icon name={icon} size={20} strokeWidth={1.75} class="ml-2 shrink-0 text-green-700" />
		{/if}
	</div>
	{#if error}
		<p id={`${id}-error`} class="flex items-center gap-1 type-caption text-red-ink">
			<Icon name="alert-dot" size={14} strokeWidth={2.25} class="shrink-0" />
			{error}
		</p>
	{:else if hint}
		<p id={`${id}-hint`} class="type-caption text-ink-2">{hint}</p>
	{/if}
</div>
