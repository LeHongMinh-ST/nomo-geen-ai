<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import type { FarmProfileFarm } from '#lib/kernel/api';
	import { productionProfileCopy } from '../constants';
	import { formatDateLabel, formatFarmNumber, provenanceBadge } from '../profile-model';
	import ProfileFieldRow from './ProfileFieldRow.svelte';

	interface Props {
		farm?: FarmProfileFarm | null;
		onEdit?: () => void;
	}

	let { farm, onEdit }: Props = $props();

	const copy = productionProfileCopy.garden;

	function provenanceFor(path: string) {
		if (!farm) return null;
		return provenanceBadge(farm.profileProvenance?.find((entry) => entry.path === path));
	}

	function locationLabel(): string {
		if (!farm?.location) return copy.notUpdated;
		return `${farm.location.provinceCode} · ${farm.location.communeCode}`;
	}
</script>

<section class="flex flex-col gap-3" aria-labelledby="farm-garden-heading">
	<div class="flex items-center gap-2.5">
		<span
			class="flex size-10 shrink-0 items-center justify-center rounded-icon-tile border border-divider bg-mint-50 text-green-700"
		>
			<Icon name="nha-vuon" size={21} strokeWidth={1.75} />
		</span>
		<h2 id="farm-garden-heading" class="type-section m-0 text-ink">
			{productionProfileCopy.sections.garden}
		</h2>
	</div>

	{#if !farm}
		<EmptyState title={copy.emptyTitle} description={copy.emptyDescription} />
	{:else}
		<div class="flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4">
			<header class="flex items-start gap-2">
				<div class="flex min-w-0 flex-1 flex-col gap-1">
					<div class="flex flex-wrap items-center gap-2">
						<h3 class="type-card-title m-0 text-ink">{farm.displayName}</h3>
						{#if provenanceFor('displayName')}
							{@const badge = provenanceFor('displayName')}
							{#if badge}
								<Badge tone={badge.tone} compact showIcon={false}>{badge.label}</Badge>
							{/if}
						{/if}
					</div>
					<span class="flex items-center gap-1 type-caption text-ink-2">
						<Icon name="vi-tri" size={14} strokeWidth={1.75} />
						{copy.locationLabel}: {locationLabel()}
					</span>
				</div>
				<Badge tone={farm.status === 'ACTIVE' ? 'safe' : 'neutral'} compact>
					{copy.statusLabels[farm.status as keyof typeof copy.statusLabels] ?? farm.status}
				</Badge>
			</header>

			<dl class="m-0 grid grid-cols-1 gap-2 sm:grid-cols-2">
				<ProfileFieldRow
					label={copy.fields.areaM2}
					value={farm.areaM2 !== null && farm.areaM2 !== undefined ? `${formatFarmNumber(farm.areaM2)} m²` : copy.notUpdated}
					provenance={provenanceFor('areaM2')}
				/>
				<ProfileFieldRow
					label={copy.fields.purpose}
					value={farm.purpose ?? copy.notUpdated}
					provenance={provenanceFor('purpose')}
				/>
				<ProfileFieldRow
					label={copy.fields.soilType}
					value={farm.soilType ?? copy.notUpdated}
					provenance={provenanceFor('soilType')}
				/>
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
			</dl>

			<div class="flex flex-wrap items-center justify-between gap-2 border-t border-line-soft pt-3">
				<span class="type-caption text-ink-2">Phiên bản hồ sơ: v{farm.profileVersion}</span>
				{#if onEdit}
					<Button variant="tonal-green" size="m" onclick={onEdit}>{copy.edit}</Button>
				{/if}
			</div>
		</div>
	{/if}
</section>
