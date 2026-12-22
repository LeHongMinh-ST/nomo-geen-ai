<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import type { FarmUnitHarvest } from '#lib/kernel/api';
	import { productionProfileCopy } from '../constants';
	import { formatDateLabel, formatFarmNumber, harvestFacts } from '../profile-model';
	import ProfileSectionHeader from './ProfileSectionHeader.svelte';

	interface Props {
		harvests: FarmUnitHarvest[];
		unitNames: Map<string, string>;
		number?: number;
		onAdd?: () => void;
	}

	let { harvests, unitNames, number = 6, onAdd }: Props = $props();

	const copy = productionProfileCopy.harvest;
	const safetyTone = { CLEAR: 'safe', UNKNOWN: 'neutral', WITHIN_WITHHOLD: 'danger' } as const;
	const shown = 3;
</script>

<section
	aria-labelledby="farm-yield-heading"
	style="margin: 14px 16px 0; padding: 16px; background: #FFFFFF; border-radius: 22px; box-shadow: 0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07)"
>
	<ProfileSectionHeader
		id="farm-yield-heading"
		{number}
		title={productionProfileCopy.sections.yield}
	>
		{#if onAdd}
			<button
				type="button"
				class="ng-btn"
				onclick={onAdd}
				style="min-height: 44px; padding: 0 14px; border-radius: 999px; background: #F3FAF4; color: #1B7A34; font-size: 14px; font-weight: 500; white-space: nowrap; flex-shrink: 0"
			>
				{copy.add}
			</button>
		{/if}
	</ProfileSectionHeader>

	{#if harvests.length === 0}
		<div style="margin-top: 8px">
			<EmptyState title={copy.emptyTitle} description={copy.emptyDescription} />
		</div>
	{:else}
		<ul style="margin: 8px 0 0; padding: 0; list-style: none">
			{#each harvests as item (item.unitId)}
				<li style="padding: 12px 0; border-top: 1px solid #EEF3EF">
					<div style="display: flex; justify-content: space-between; align-items: baseline; gap: 12px">
						<b style="font-size: 15px; font-weight: 600; color: #10261A">
							{unitNames.get(item.unitId) ?? ''}
						</b>
						<b style="font-size: 17px; font-weight: 700; color: #1B7A34; text-align: right">
							{item.totals
								.map(
									(total) =>
										`${total.approx ? '~' : ''}${formatFarmNumber(total.quantity)} ${total.unit}`
								)
								.join(' + ') || copy.noQuantity}
						</b>
					</div>
					<p style="margin: 2px 0 0; font-size: 13px; color: #5F6F66">
						{[
							copy.count(item.count),
							item.withoutQuantity > 0 && item.totals.length > 0
								? copy.withoutQuantity(item.withoutQuantity)
								: '',
							item.yieldKgPerM2 !== null ? copy.perArea(formatFarmNumber(item.yieldKgPerM2)) : ''
						]
							.filter(Boolean)
							.join(' · ')}
					</p>
					<ul style="margin: 8px 0 0; padding: 0; list-style: none; display: grid; gap: 8px">
						{#each item.records.slice(0, shown) as record (record.eventId)}
							<li style="display: grid; gap: 4px; font-size: 14px; color: #3F5560">
								<span>{formatDateLabel(record.harvestedAt)} · {harvestFacts(record)}</span>
								<Badge tone={safetyTone[record.safety]} compact>
									{copy.safetyLabels[record.safety]}
								</Badge>
							</li>
						{/each}
					</ul>
				</li>
			{/each}
		</ul>
	{/if}
</section>
