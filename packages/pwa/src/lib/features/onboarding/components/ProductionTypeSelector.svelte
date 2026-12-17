<script lang="ts">
	import { Icon, InlineBanner } from '#lib/components';
	import { cn } from '#lib/utils/cn';
	import { onboardingFlowCopy, productionTypeOptions } from '../constants';
	import type { ProductionDomain, ProductionTypeOption } from '../types';

	interface Props {
		options?: readonly ProductionTypeOption[];
		values?: string[];
		disabled?: boolean;
		error?: string;
		class?: string;
		onchange?: (values: string[], domains: ProductionDomain[]) => void;
	}

	let {
		options = productionTypeOptions,
		values = $bindable<string[]>([]),
		disabled = false,
		error,
		class: className = '',
		onchange
	}: Props = $props();

	const copy = onboardingFlowCopy.productionType;
	const selectedDomains = $derived.by<ProductionDomain[]>(() => {
		const set = new Set<ProductionDomain>();
		for (const option of options) {
			if (values.includes(option.value)) {
				for (const domain of option.domains) set.add(domain);
			}
		}
		return [...set];
	});
	const modeLabel = $derived(
		selectedDomains.length === 0
			? ''
			: selectedDomains.length > 1
				? copy.modes.mixed
				: copy.modes[selectedDomains[0]]
	);

	function toggle(value: string) {
		if (disabled) return;
		const next = values.includes(value)
			? values.filter((item) => item !== value)
			: [...values, value];
		values = next;
		const domains = new Set<ProductionDomain>();
		for (const option of options) {
			if (next.includes(option.value)) {
				for (const domain of option.domains) domains.add(domain);
			}
		}
		onchange?.(next, [...domains]);
	}
</script>

<div class={cn('flex flex-col gap-3', className)}>
	<div class="flex flex-col gap-1">
		<h2 class="type-section m-0 text-ink">{copy.title}</h2>
		<p class="m-0 type-caption text-ink-2">{copy.subtitle}</p>
	</div>

	<fieldset class="m-0 grid grid-cols-2 gap-2 border-0 p-0" aria-label={copy.title}>
		{#each options as option (option.value)}
			{@const selected = values.includes(option.value)}
			<button
				type="button"
				aria-pressed={selected}
				{disabled}
				class={cn(
					'flex min-h-[76px] items-start gap-2.5 rounded-block border-[1.5px] p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60',
					selected
						? 'border-green-action bg-mint-50 text-green-700'
						: 'border-card-border bg-white text-ink active:bg-surface-fill'
				)}
				onclick={() => toggle(option.value)}
			>
				<span
					class={cn(
						'flex size-9 shrink-0 items-center justify-center rounded-icon-tile-sm border',
						selected ? 'border-mint-200 bg-white text-green-700' : 'border-divider bg-mint-50 text-green-700'
					)}
				>
					<Icon name={option.icon ?? 'trong-trot'} size={19} strokeWidth={1.75} />
				</span>
				<span class="flex min-w-0 flex-1 flex-col gap-0.5">
					<span class="text-15 leading-5 font-medium">{option.label}</span>
					{#if option.description}
						<span class="type-caption text-ink-2">{option.description}</span>
					{/if}
				</span>
				{#if selected}
					<Icon name="check" size={16} strokeWidth={2.5} class="shrink-0 text-green-700" />
				{/if}
			</button>
		{/each}
	</fieldset>

	{#if modeLabel}
		<p class="m-0 rounded-block border border-mint-200 bg-mint-50 px-3 py-2 type-caption text-green-700" role="status">
			{copy.modeLabel(modeLabel)}
		</p>
	{:else}
		<p class="m-0 type-caption text-ink-2">{copy.empty}</p>
	{/if}

	{#if error}
		<InlineBanner tone="danger" description={error} />
	{/if}
</div>
