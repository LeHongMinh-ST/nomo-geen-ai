<script lang="ts">
	import { Icon } from '#lib/components';
	import type { IconName } from '#lib/icons/paths';
	import { cn } from '#lib/utils/cn';
	import { onboardingFlowCopy } from '../constants';
	import type { StartChoiceValue } from '../types';

	interface Props {
		choice: StartChoiceValue;
		title?: string;
		description?: string;
		icon?: IconName;
		ctaLabel?: string;
		selected?: boolean;
		disabled?: boolean;
		class?: string;
		onchoose?: (choice: StartChoiceValue) => void;
	}

	let {
		choice,
		title,
		description,
		icon,
		ctaLabel,
		selected = false,
		disabled = false,
		class: className = '',
		onchoose
	}: Props = $props();

	const preset = $derived(onboardingFlowCopy.startChoice.options[choice]);
	const resolvedTitle = $derived(title ?? preset.title);
	const resolvedDescription = $derived(description ?? preset.description);
	const resolvedIcon = $derived(icon ?? (choice === 'declare_farm' ? 'nha-vuon' : 'hoi-dap'));
	const resolvedCta = $derived(ctaLabel ?? preset.cta);
</script>

<button
	type="button"
	aria-pressed={selected}
	disabled={disabled || !onchoose}
	class={cn(
		'flex min-h-[132px] w-full flex-col gap-3 rounded-card border-[1.5px] p-4 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60',
		selected
			? 'border-green-action bg-mint-50 text-green-700'
			: 'border-card-border bg-white text-ink active:bg-surface-fill',
		className
	)}
	onclick={() => !disabled && onchoose?.(choice)}
>
	<span class="flex items-start gap-3">
		<span
			class={cn(
				'flex size-11 shrink-0 items-center justify-center rounded-icon-tile border',
				selected ? 'border-mint-200 bg-white text-green-700' : 'border-divider bg-mint-50 text-green-700'
			)}
		>
			<Icon name={resolvedIcon} size={22} strokeWidth={1.75} />
		</span>
		<span class="flex min-w-0 flex-1 flex-col gap-1">
			<span class="text-17 leading-6 font-semibold text-ink">{resolvedTitle}</span>
			<span class="type-caption text-ink-2">{resolvedDescription}</span>
		</span>
	</span>
	<span class="mt-auto inline-flex min-h-11 items-center gap-1 text-15 font-medium text-green-700">
		{resolvedCta}
		<Icon name="chevron-right" size={18} strokeWidth={1.75} />
	</span>
</button>
