<script lang="ts">
	import EmptyState from '#lib/components/EmptyState.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import { resolveLocationLabel } from '#lib/features/home';
	import type {
		FarmProfileFarm,
		FarmProfileSite,
		FarmProfileUnit,
		GardenAreaSummary,
	} from '#lib/kernel/api';
	import { productionProfileCopy } from '../constants';
	import {
		areaLabel,
		formatDateLabel,
		formatFarmNumber,
		provenanceBadge,
		unitAgeDays,
	} from '../profile-model';
	import ProfileFieldRow from './ProfileFieldRow.svelte';
	import ProfileSectionHeader from './ProfileSectionHeader.svelte';

	interface Props {
		farm?: FarmProfileFarm | null;
		sites?: FarmProfileSite[];
		areaSummary?: GardenAreaSummary;
		number?: number;
		onEdit?: () => void;
		onEditSite?: (site: FarmProfileSite) => void;
		onEditUnit?: (site: FarmProfileSite, unit: FarmProfileUnit) => void;
		now?: Date;
	}

	let {
		farm,
		sites = [],
		areaSummary,
		number = 1,
		onEdit,
		onEditSite,
		onEditUnit,
		now,
	}: Props = $props();

	const copy = productionProfileCopy.garden;
	const overview = productionProfileCopy.overview;
	let selectedSiteId = $state<string | null>(null);

	const activeSite = $derived(
		sites.find((site) => site.id === selectedSiteId) ?? sites[0] ?? null,
	);

	const plantedLabel = $derived.by(() => {
		const source = activeSite ? [activeSite] : sites;
		const labels = source
			.flatMap((site) => site.units ?? [])
			.filter((unit) => unit.status === 'ACTIVE')
			.map((unit) => unit.speciesLabel);
		const unique = [...new Set(labels.filter(Boolean))];
		return unique.length > 0 ? unique.join(', ') : copy.notUpdated;
	});

	function unitCountLabel(unit: FarmProfileUnit): string {
		if (unit.domain === 'CROP') {
			return unit.plantCount ? copy.plantCount(formatFarmNumber(unit.plantCount)) : '';
		}
		const count = unit.stockCount ?? unit.plantCount;
		return count ? copy.stockCount(formatFarmNumber(count)) : '';
	}

	function unitDetails(unit: FarmProfileUnit): string[] {
		const status =
			productionProfileCopy.care.seasonLabels[
				unit.status as keyof typeof productionProfileCopy.care.seasonLabels
			] ?? unit.status;
		const age = unit.status === 'ACTIVE' ? unitAgeDays(unit.startDate, now) : null;
		return [
			unit.variety ? copy.variety(unit.variety) : '',
			unit.areaM2 ? `${formatFarmNumber(unit.areaM2)} m²` : '',
			unitCountLabel(unit),
			age === null ? '' : copy.age(age, unit.domain === 'CROP'),
			unit.status === 'ACTIVE' ? '' : status,
		].filter(Boolean);
	}

	function provenanceFor(path: string) {
		if (!farm) return null;
		return provenanceBadge(farm.profileProvenance?.find((entry) => entry.path === path));
	}

	function locationLabel(): string {
		if (!farm?.location) return copy.notUpdated;
		return resolveLocationLabel(farm.location.provinceCode, farm.location.communeCode);
	}

	function farmStatusLabel(): string {
		if (!farm) return copy.notUpdated;
		return (
			copy.statusLabels[farm.status as keyof typeof copy.statusLabels] ?? farm.status
		);
	}
</script>

<section
	aria-labelledby="farm-garden-heading"
	style="margin: 14px 16px 0; padding: 16px; background: #FFFFFF; border-radius: 22px; box-shadow: 0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07)"
>
	<ProfileSectionHeader id="farm-garden-heading" {number} title={productionProfileCopy.sections.garden}>
		{#if onEdit}
			<button
				type="button"
				class="ng-btn"
				aria-label={farm ? copy.edit : copy.declare}
				onclick={onEdit}
				style="height: 36px; padding: 0 12px; border-radius: 999px; background: #F3FAF4; color: #1B7A34; font-size: 14px; font-weight: 500; display: flex; align-items: center; gap: 4px; box-sizing: border-box;"
			>
				<svg
					aria-hidden="true"
					width="15"
					height="15"
					viewBox="0 0 24 24"
					fill="none"
					stroke="#1B7A34"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<path
						d={farm
							? 'M12 20h9 M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z'
							: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z M19 11a7 7 0 0 1-14 0 M12 18v3'}
					/>
				</svg>{farm ? overview.editAction : copy.declareAction}
			</button>
		{/if}
	</ProfileSectionHeader>

	{#if !farm}
		<div style="margin-top: 8px">
			<EmptyState title={copy.emptyTitle} description={copy.emptyDescription} />
			<p style="margin: 10px 2px 0; font-size: 13px; color: #5F6F66">
				{productionProfileCopy.care.emptySitesTitle}
			</p>
		</div>
	{:else}
		<div style="margin-top: 8px">
			{#if sites.length > 0}
				<fieldset
					style="display: flex; gap: 8px; margin: 0 0 4px; padding: 0; border: 0; overflow-x: auto; scrollbar-width: none"
					aria-label={productionProfileCopy.care.sitesTitle}
				>
					{#each sites as site (site.id)}
						{@const active = activeSite?.id === site.id}
						<button
							type="button"
							class="ng-btn"
							aria-pressed={active}
							onclick={() => (selectedSiteId = site.id)}
							style="height: 36px; padding: 0 14px; border-radius: 999px; {active
								? 'background: #1E8B3C; color: #FFFFFF;'
								: 'border: 1px solid #DCE6DF; box-sizing: border-box; background: #FFFFFF; color: #10261A;'} font-size: 14px; font-weight: {active
								? 500
								: 400}; display: flex; align-items: center; gap: 4px; white-space: nowrap; flex-shrink: 0;"
						>
							<span>{site.name}</span>{#if site.areaM2 !== null && site.areaM2 !== undefined}
								<span>· {areaLabel(site.areaM2, site.areaPrecision === 'APPROX')}</span>{/if}
						</button>
					{/each}
				</fieldset>
			{/if}

			<dl style="margin: 0">
				<ProfileFieldRow
					label={copy.fields.displayName}
					value={farm.displayName}
					provenance={provenanceFor('displayName')}
				/>
				<ProfileFieldRow label={copy.locationLabel} value={locationLabel()} />
				{#if areaSummary && sites.length > 0 && areaSummary.allocatedM2 > 0}
					<ProfileFieldRow
						label={copy.area.allocated}
						value={[
							areaLabel(areaSummary.allocatedM2),
							areaSummary.sitesWithoutArea > 0
								? copy.area.unknown(areaSummary.sitesWithoutArea)
								: '',
						]
							.filter(Boolean)
							.join(' · ')}
					/>
					{#if areaSummary.remainingM2 !== null}
						<ProfileFieldRow
							label={areaSummary.remainingM2 < 0 ? copy.area.over : copy.area.remaining}
							value={areaLabel(Math.abs(areaSummary.remainingM2))}
						/>
					{/if}
				{/if}
				<ProfileFieldRow
					label={copy.fields.soilType}
					value={farm.soilType ?? copy.notUpdated}
					provenance={provenanceFor('soilType')}
				/>
				<div
					style="display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; padding: 11px 0; font-size: 15px"
				>
					<dt style="color: #5F6F66">{copy.growingLabel}</dt>
					<dd style="margin: 0; display: flex; flex-direction: column; align-items: flex-end; gap: 2px">
						<b style="font-weight: 600; text-align: right; color: #10261A">{plantedLabel}</b>
						{#if farm.purpose}
							<span style="font-size: 13px; color: #5F6F66">{farm.purpose}</span>
						{/if}
					</dd>
				</div>
			</dl>
			{#if (areaSummary?.remainingM2 ?? 0) < 0}
				<InlineBanner tone="warn" description={copy.area.overHint} />
			{/if}
			{#if activeSite?.units?.length}
				<ul aria-label={copy.unitsTitle} style="margin: 0; padding: 0; list-style: none">
					{#each activeSite.units as unit (unit.id)}
						<li
							style="display: flex; justify-content: space-between; gap: 12px; padding: 8px 0; border-top: 1px solid #EEF3EF; font-size: 14px"
						>
							<span style="color: #10261A">{unit.speciesLabel}</span>
							<span style="display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 2px 8px; color: #5F6F66">
								{#each unitDetails(unit) as detail (detail)}
									<span>{detail}</span>
								{:else}
									<span>{copy.notUpdated}</span>
								{/each}
							</span>
						</li>
					{/each}
				</ul>
			{/if}
			<details style="margin-top: 4px">
				<summary
					style="cursor: pointer; font-size: 14px; font-weight: 500; color: #1B7A34; min-height: 32px; display: flex; align-items: center"
				>
					Thông tin chi tiết
				</summary>
				<dl style="margin: 0">
					<ProfileFieldRow
						label={copy.fields.waterSource}
						value={farm.waterSource ?? copy.notUpdated}
						provenance={provenanceFor('waterSource')}
					/>
					<ProfileFieldRow
						label={copy.fields.expectedStartAt}
						value={formatDateLabel(farm.expectedStartAt)}
						provenance={provenanceFor('expectedStartAt')}
					/>
					<ProfileFieldRow
						label={copy.fields.soilNotes}
						value={farm.soilNotes ?? copy.notUpdated}
						provenance={provenanceFor('soilNotes')}
					/>
					<ProfileFieldRow
						label={copy.fields.baselineInputNote}
						value={farm.baselineInputNote ?? copy.notUpdated}
						provenance={provenanceFor('baselineInputNote')}
					/>
					<ProfileFieldRow
						label="Trạng thái"
						value={farmStatusLabel()}
						divider={false}
					/>
				</dl>
			</details>
			{#if sites.length === 0}
				<p style="margin: 10px 0 0; font-size: 13px; color: #5F6F66">
					{productionProfileCopy.care.emptySitesTitle}
				</p>
			{:else if onEditSite || onEditUnit}
				<div style="display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px">
					{#each sites as site (site.id)}
						{#if onEditSite}
							<button
								type="button"
								class="ng-btn"
								aria-label={productionProfileCopy.care.editSite(site.name)}
								onclick={() => onEditSite?.(site)}
								style="height: 30px; padding: 0 10px; border-radius: 999px; background: #F3FAF4; color: #1B7A34; font-size: 12px; font-weight: 500; display: flex; align-items: center; box-sizing: border-box;"
							>
								Sửa {site.name}
							</button>
						{/if}
						{#if onEditUnit}
							{#each site.units ?? [] as unit (unit.id)}
								<button
									type="button"
									class="ng-btn"
									aria-label={productionProfileCopy.care.editUnit(unit.speciesLabel)}
									onclick={() => onEditUnit?.(site, unit)}
									style="height: 30px; padding: 0 10px; border-radius: 999px; background: #F3FAF4; color: #1B7A34; font-size: 12px; font-weight: 500; display: flex; align-items: center; box-sizing: border-box;"
								>
									Sửa {unit.speciesLabel}
								</button>
							{/each}
						{/if}
					{/each}
				</div>
			{/if}
		</div>
	{/if}
</section>
