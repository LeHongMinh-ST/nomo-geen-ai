<script lang="ts">
	import { cn } from '#lib/utils/cn';

	interface Props {
		checked?: boolean;
		label: string;
		description?: string;
		disabled?: boolean;
		class?: string;
		onchange?: (checked: boolean) => void;
	}

	let {
		checked = $bindable(false),
		label,
		description,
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

<button
	type="button"
	role="switch"
	aria-checked={checked}
	aria-disabled={disabled || undefined}
	disabled={disabled}
	class={cn(
		'flex min-h-11 w-full items-center gap-3 text-left text-ink disabled:cursor-not-allowed disabled:opacity-60',
		className
	)}
	onclick={toggle}
>
	<span class="flex min-w-0 flex-1 flex-col gap-0.5">
		<span class="text-15 font-normal">{label}</span>
		{#if description}<span class="type-caption text-ink-2">{description}</span>{/if}
	</span>
	<span
		class={cn(
			'relative block h-7 w-12 shrink-0 rounded-pill transition-colors',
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
