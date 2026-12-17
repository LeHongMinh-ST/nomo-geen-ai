<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { cn } from '#lib/utils/cn';
	import { cameraCopy } from '../constants';
	import type { IpmCategory, IpmMeasure } from '../types';

	interface Props {
		measures?: IpmMeasure[];
		title?: string;
		emptyText?: string;
		class?: string;
	}

	let {
		measures = [],
		title = cameraCopy.diagnosis.ipmTitle,
		emptyText = cameraCopy.diagnosis.ipmEmpty,
		class: className = ''
	}: Props = $props();

	const categoryOrder: IpmCategory[] = ['cultural', 'biological', 'chemical'];

	const groups = $derived.by(() => {
		return categoryOrder
			.map((category, index) => ({
				category,
				step: cameraCopy.diagnosis.ipmCategories[category].step,
				label: cameraCopy.diagnosis.ipmCategories[category].label,
				icon: cameraCopy.diagnosis.ipmCategories[category].icon,
				items: measures.filter((measure) => measure.category === category),
				order: index
			}))
			.filter((group) => group.items.length > 0);
	});
	const hasChemical = $derived(groups.some((group) => group.category === 'chemical'));
</script>

<section class={cn('flex flex-col gap-2.5', className)}>
	<h4 class="m-0 text-15 font-semibold text-ink">{title}</h4>
	{#if groups.length}
		<ol class="m-0 flex list-none flex-col gap-2.5 p-0">
			{#each groups as group (group.category)}
				<li class="flex flex-col gap-2 rounded-block border border-line-soft bg-surface-tint p-3">
					<div class="flex items-center gap-2">
						<span
							class="flex size-7 shrink-0 items-center justify-center rounded-pill bg-mint-100 text-13 font-semibold text-green-700"
						>
							{group.step}
						</span>
						<Icon
							name={group.icon}
							size={18}
							strokeWidth={1.75}
							class="shrink-0 text-green-700"
						/>
						<span class="text-15 font-semibold text-ink">{group.label}</span>
					</div>
					<ul class="m-0 flex list-none flex-col gap-2 p-0 pl-1">
						{#each group.items as item, index (`${group.category}-${item.id ?? item.title}-${index}`)}
							<li class="flex flex-col gap-1">
								<span class="text-15 font-medium text-ink">{item.title}</span>
								{#if item.detail}
									<span class="type-body text-ink-2">{item.detail}</span>
								{/if}
								{#if item.productName}
									<span class="type-caption text-ink-2">
										{cameraCopy.diagnosis.ipmFields.product}: {item.productName}
									</span>
								{/if}
								{#if item.activeIngredient}
									<span class="type-caption text-ink-2">
										{cameraCopy.diagnosis.ipmFields.activeIngredient}: {item.activeIngredient}
									</span>
								{/if}
								{#if item.dosage}
									<span class="type-caption text-ink-2">
										{cameraCopy.diagnosis.ipmFields.dosage}: {item.dosage}
									</span>
								{/if}
							</li>
						{/each}
					</ul>
				</li>
			{/each}
		</ol>
		{#if hasChemical}
			<p class="m-0 rounded-block bg-surface-fill px-3 py-2 type-caption text-ink-2">
				{cameraCopy.diagnosis.chemicalNote}
			</p>
		{/if}
	{:else}
		<p class="m-0 type-caption text-ink-2">{emptyText}</p>
	{/if}
</section>
