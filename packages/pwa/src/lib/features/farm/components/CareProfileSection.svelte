<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import type { FarmProfileSite, FarmProfileUnit, FarmRecordEvent } from '#lib/kernel/api';
	import { productionProfileCopy } from '../constants';
	import { eventToLogEntry, formatFarmNumber, unitToProductionUnitData } from '../profile-model';
	import LogTimeline from './LogTimeline.svelte';
	import ProductionUnitCard from './ProductionUnitCard.svelte';

	interface Props {
		sites: FarmProfileSite[];
		events: FarmRecordEvent[];
		onEditSite?: (site: FarmProfileSite) => void;
		onEditUnit?: (site: FarmProfileSite, unit: FarmProfileUnit) => void;
	}

	let { sites, events, onEditSite, onEditUnit }: Props = $props();

	const copy = productionProfileCopy.care;

	const unitLookup = $derived.by(() => {
		const lookup = new Map<string, string>();
		for (const site of sites) {
			for (const unit of site.units ?? []) lookup.set(unit.id, unit.speciesLabel);
		}
		return lookup;
	});
	const siteLookup = $derived.by(() => {
		const lookup = new Map<string, string>();
		for (const site of sites) lookup.set(site.id, site.name);
		return lookup;
	});
	const logEntries = $derived(
		events.map((event) =>
			eventToLogEntry(event, {
				...(event.unitId && unitLookup.has(event.unitId)
					? { unitName: unitLookup.get(event.unitId) }
					: {}),
				...(event.siteId && siteLookup.has(event.siteId)
					? { siteName: siteLookup.get(event.siteId) }
					: {}),
			}),
		),
	);
</script>

<section class="flex flex-col gap-3" aria-labelledby="farm-care-heading">
	<div class="flex items-center gap-2.5">
		<span
			class="flex size-10 shrink-0 items-center justify-center rounded-icon-tile border border-divider bg-mint-50 text-green-700"
		>
			<Icon name="nhat-ky" size={21} strokeWidth={1.75} />
		</span>
		<h2 id="farm-care-heading" class="type-section m-0 text-ink">
			{productionProfileCopy.sections.care}
		</h2>
	</div>

	<div class="flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">{copy.sitesTitle}</h3>
		{#if sites.length === 0}
			<EmptyState title={copy.emptySitesTitle} description={copy.emptySitesDescription} />
		{:else}
			<div class="flex flex-col gap-3">
				{#each sites as site (site.id)}
					<article
						class="flex flex-col gap-2.5 rounded-block border border-line-soft bg-surface-tint p-3"
						aria-label={site.name}
					>
						<header class="flex items-start gap-2">
							<div class="flex min-w-0 flex-1 flex-col gap-0.5">
								<h4 class="m-0 text-16 font-semibold text-ink">{site.name}</h4>
								<span class="type-caption text-ink-2">
									{copy.siteTypeLabels[site.type as keyof typeof copy.siteTypeLabels] ?? site.type}
									{#if site.areaM2 !== null && site.areaM2 !== undefined}
										· {formatFarmNumber(site.areaM2)} m²
									{/if}
								</span>
							</div>
							<Badge tone={site.status === 'ACTIVE' ? 'safe' : 'neutral'} compact>
								{productionProfileCopy.forms.siteStatusLabels[site.status as keyof typeof productionProfileCopy.forms.siteStatusLabels] ?? site.status}
							</Badge>
						</header>
						{#if onEditSite}
							<Button
								variant="tonal-green"
								size="m"
								onclick={() => onEditSite?.(site)}
							>
								{copy.editSite(site.name)}
							</Button>
						{/if}
						{#if (site.units ?? []).length === 0}
							<p class="m-0 type-caption text-ink-2">Chưa có đơn vị sản xuất trong khu vực này.</p>
						{:else}
							<div class="flex flex-col gap-2.5">
								{#each site.units as unit (unit.id)}
									<div class="flex flex-col gap-2">
										<ProductionUnitCard unit={unitToProductionUnitData(unit, site.name)} />
										{#if onEditUnit}
											<Button
												variant="tonal-green"
												size="m"
												onclick={() => onEditUnit?.(site, unit)}
											>
												{copy.editUnit(unit.speciesLabel)}
											</Button>
										{/if}
									</div>
								{/each}
							</div>
						{/if}
					</article>
				{/each}
			</div>
		{/if}
	</div>

	<div class="rounded-card border-[1.5px] border-card-border bg-white p-4">
		<LogTimeline
			entries={logEntries}
			title={copy.logsTitle}
			emptyTitle={copy.emptyLogsTitle}
			emptyDescription={copy.emptyLogsDescription}
		/>
	</div>
</section>
