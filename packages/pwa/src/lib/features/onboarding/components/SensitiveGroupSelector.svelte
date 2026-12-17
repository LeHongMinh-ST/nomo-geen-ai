<script lang="ts">
	import { Checkbox } from '#lib/components';
	import { cn } from '#lib/utils/cn';
	import { onboardingFlowCopy } from '../constants';

	interface Props {
		values?: string[];
		disabled?: boolean;
		class?: string;
		onchange?: (values: string[]) => void;
	}

	let {
		values = $bindable<string[]>([]),
		disabled = false,
		class: className = '',
		onchange
	}: Props = $props();

	const copy = onboardingFlowCopy.sensitiveGroup;

	function toggle(value: string, checked: boolean) {
		if (disabled) return;
		const next = checked
			? [...new Set([...values, value])]
			: values.filter((item) => item !== value);
		values = next;
		onchange?.(next);
	}
</script>

<fieldset class={cn('m-0 flex flex-col gap-2 border-0 p-0', className)} aria-label={copy.title}>
	<legend class="p-0">
		<span class="type-section block text-ink">{copy.title}</span>
		<span class="mt-1 block type-caption font-normal text-ink-2">{copy.subtitle}</span>
	</legend>
	{#each copy.options as option (option.value)}
		<Checkbox
			checked={values.includes(option.value)}
			label={option.label}
			description={option.description}
			disabled={disabled}
			onchange={(checked) => toggle(option.value, checked)}
		/>
	{/each}
	{#if values.length === 0}
		<p class="m-0 type-caption text-ink-2">{copy.empty}</p>
	{/if}
</fieldset>
