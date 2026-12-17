<script lang="ts">
	import { cn } from '#lib/utils/cn';
	import Icon from './Icon.svelte';

	interface Props {
		checked?: boolean;
		label: string;
		description?: string;
		error?: string;
		required?: boolean;
		disabled?: boolean;
		class?: string;
		onchange?: (checked: boolean) => void;
	}

	let {
		checked = $bindable(false),
		label,
		description,
		error,
		required = false,
		disabled = false,
		class: className = '',
		onchange
	}: Props = $props();

	function toggle() {
		if (disabled) return;
		checked = !checked;
		onchange?.(checked);
	}
</script>

<div class={cn('flex flex-col gap-1', className)}>
	<button
		type="button"
		role="switch"
		aria-checked={checked}
		aria-disabled={disabled || undefined}
		aria-invalid={error ? 'true' : undefined}
		disabled={disabled}
		class="flex min-h-11 w-full items-center gap-3 text-left text-ink disabled:cursor-not-allowed disabled:opacity-60"
		onclick={toggle}
	>
		<span class="flex min-w-0 flex-1 flex-col gap-0.5">
			<span class="text-15 font-normal">
				{label}
				{#if required}<span class="text-red-ink" aria-hidden="true">*</span>{/if}
			</span>
			{#if description}<span class="type-caption text-ink-2">{description}</span>{/if}
		</span>
		<span
			class={cn(
				'relative block h-7 w-12 shrink-0 rounded-pill transition-colors',
				error ? 'ring-2 ring-red-500/40' : '',
				checked ? 'bg-green-600' : 'bg-surface-fill'
			)}
			aria-hidden="true"
		>
			<span
				class={cn(
					'absolute top-0.5 size-6 rounded-pill bg-white shadow-lift-sm transition-transform',
					checked ? 'translate-x-5' : 'translate-x-0.5'
				)}
			></span>
		</span>
	</button>
	{#if error}
		<p class="m-0 flex items-center gap-1 type-caption text-red-ink" role="alert">
			<Icon name="alert-circle" size={16} strokeWidth={2} class="shrink-0" />
			{error}
		</p>
	{/if}
</div>

