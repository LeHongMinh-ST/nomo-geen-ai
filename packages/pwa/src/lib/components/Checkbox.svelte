<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { cn } from '#lib/utils/cn';
	import Icon from './Icon.svelte';

	interface Props
		extends Omit<HTMLInputAttributes, 'type' | 'checked' | 'class' | 'children' | 'onchange'> {
		checked?: boolean;
		label: string;
		description?: string;
		error?: string;
		class?: string;
		onchange?: (checked: boolean) => void;
	}

	let {
		checked = $bindable(false),
		label,
		description,
		error,
		class: className = '',
		onchange,
		disabled,
		required,
		...rest
	}: Props = $props();

	function handleChange(event: Event & { currentTarget: HTMLInputElement }) {
		checked = event.currentTarget.checked;
		onchange?.(checked);
	}
</script>

<div class={cn('flex flex-col gap-1', className)}>
	<label
		class={cn(
			'flex min-h-11 items-start gap-3 text-ink',
			disabled && 'cursor-not-allowed opacity-60'
		)}
	>
		<input
			type="checkbox"
			class="peer sr-only"
			bind:checked
			{disabled}
			{required}
			aria-invalid={error ? 'true' : undefined}
			onchange={handleChange}
			{...rest}
		/>
		<span
			class={cn(
				'mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-lg border-[1.5px] bg-white transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue-600',
				error ? 'border-red-500' : checked ? 'border-green-600 bg-green-600 text-white' : 'border-card-border'
			)}
			aria-hidden="true"
		>
			{#if checked}<Icon name="check" size={15} strokeWidth={3} />{/if}
		</span>
		<span class="flex min-w-0 flex-1 flex-col gap-0.5">
			<span class="text-15 font-normal">
				{label}
				{#if required}<span class="text-red-ink" aria-hidden="true">*</span>{/if}
			</span>
			{#if description}<span class="type-caption text-ink-2">{description}</span>{/if}
		</span>
	</label>
	{#if error}
		<p class="m-0 flex items-center gap-1 type-caption text-red-ink" role="alert">
			<Icon name="alert-circle" size={16} strokeWidth={2} class="shrink-0" />
			{error}
		</p>
	{/if}
</div>

