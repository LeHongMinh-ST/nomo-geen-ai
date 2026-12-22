<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import {
		DisclaimerNote,
		SafetyWindowCard,
		VietGapAssessment,
		type VietGapUnit,
	} from '#lib/features/safety';
	import type { FarmProfileSafetyBlock, FarmUnitHarvest } from '#lib/kernel/api';
	import { productionProfileCopy } from '../constants';
	import {
		safetyGroupLabel,
		safetyProfileGroups,
		safetyVerdictLabel,
		safetyWindowToData,
	} from '../profile-model';
	import ProfileSectionHeader from './ProfileSectionHeader.svelte';

	interface Props {
		safety?: FarmProfileSafetyBlock;
		unitNames?: Map<string, string>;
		units?: VietGapUnit[];
		harvests?: FarmUnitHarvest[];
		onEvaluated?: () => void;
	}

	let {
		safety,
		unitNames = new Map<string, string>(),
		units = [],
		harvests = [],
		onEvaluated
	}: Props = $props();

	const copy = productionProfileCopy.safety;
	const productCopy = productionProfileCopy.productEvaluation;
	const harvestCopy = productionProfileCopy.harvest;
	const rated = $derived(harvests.filter((item) => Object.keys(item.qualityCounts).length > 0));
	const available = $derived(safety?.available === true);
	const groups = $derived(safetyProfileGroups(safety?.profile ?? null));
	const windows = $derived(
		available
			? (safety?.windows ?? []).map((window) =>
					safetyWindowToData(window, unitNames.get(window.unitId)),
				)
			: [],
	);
	const latestCheck = $derived(available ? (safety?.latestCheck ?? null) : null);
	const embeddedShell = 'rounded-none border-0 bg-transparent p-0 shadow-none';
</script>

<section
	aria-labelledby="farm-safety-heading"
	style="margin: 0 16px 14px; padding: 16px; background: #FFFFFF; border-radius: 22px; box-shadow: 0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07)"
>
	<ProfileSectionHeader
		id="farm-safety-heading"
		title={productionProfileCopy.sections.product}
	/>

	<div style="margin-top: 8px; display: flex; flex-direction: column; gap: 10px">
		<div style="border-bottom: 1px solid #EEF3EF; padding-bottom: 10px">
			<b style="font-size: 15px; font-weight: 600">{harvestCopy.qualityTitle}</b>
			{#if rated.length === 0}
				<p style="margin: 4px 0 0; font-size: 13px; color: #5F6F66">{harvestCopy.qualityEmpty}</p>
			{:else}
				<ul style="margin: 6px 0; padding: 0; list-style: none; display: grid; gap: 6px">
					{#each rated as item (item.unitId)}
						<li style="display: flex; justify-content: space-between; gap: 12px; font-size: 14px">
							<span>{unitNames.get(item.unitId) ?? ''}</span>
							<span style="color: #3F5560; text-align: right">
								{Object.entries(harvestCopy.qualityLabels)
									.filter(([key]) => item.qualityCounts[key])
									.map(([key, label]) => harvestCopy.qualityCount(label, item.qualityCounts[key]))
									.join(' · ')}
							</span>
						</li>
					{/each}
				</ul>
				<p style="margin: 0; font-size: 13px; color: #5F6F66">{harvestCopy.qualityNote}</p>
			{/if}
		</div>
		<div>
			<div style="display: flex; justify-content: space-between; align-items: center; gap: 10px">
				<b style="font-size: 15px; font-weight: 600">{productCopy.vietGapTitle}</b>
			</div>
			{#each units as unit (unit.id)}
				{@const rating = safety?.standards?.find((item) => item.unitId === unit.id)}
				<div style="display: flex; justify-content: space-between; gap: 12px; margin-top: 6px; font-size: 14px">
					<span>{unit.label}</span>
					<span
						style="font-weight: 600; color: {!rating
							? '#5F6F66'
							: rating.passed === rating.total
								? '#1B7A34'
								: '#9A5B00'}"
					>
						{rating
							? productionProfileCopy.main.passed(rating.passed, rating.total)
							: productionProfileCopy.main.notRated}
					</span>
				</div>
			{/each}
			<details style="margin-top: 4px">
				<summary
					style="cursor: pointer; font-size: 14px; font-weight: 500; color: #1B7A34; min-height: 32px; display: flex; align-items: center"
				>
					Chi tiết VietGAP & an toàn
				</summary>
				<div style="margin-top: 8px; display: flex; flex-direction: column; gap: 10px">
					<VietGapAssessment {units} {onEvaluated} class={embeddedShell} />
					<div style="display: flex; flex-direction: column; gap: 8px; border-top: 1px solid #EEF3EF; padding-top: 10px">
						<h3 style="margin: 0; font-size: 15px; font-weight: 600; color: #10261A">{copy.profileTitle}</h3>
						{#if groups.length === 0}
							<p style="margin: 0; font-size: 13px; color: #5F6F66">{copy.noProfile}</p>
						{:else}
							<ul style="margin: 0; display: flex; list-style: none; flex-wrap: wrap; gap: 8px; padding: 0">
								{#each groups as group (group)}
									<li>
										<Badge tone="info" compact showIcon={false}>{safetyGroupLabel(group)}</Badge>
									</li>
								{/each}
							</ul>
						{/if}
						<h3 style="margin: 4px 0 0; font-size: 15px; font-weight: 600; color: #10261A">{copy.windowsTitle}</h3>
						{#if !available}
							<InlineBanner tone="warn" description={copy.unavailable} />
						{:else}
							{#if latestCheck}
								<div
									style="display: flex; flex-direction: column; gap: 4px; border-radius: 14px; background: #F3FAF4; padding: 10px"
								>
									<span style="font-size: 13px; color: #5F6F66">{copy.verdictLabel}</span>
									<span style="font-size: 15px; font-weight: 600; color: #10261A">
										{safetyVerdictLabel(latestCheck)}
									</span>
									<span style="font-size: 13px; color: #5F6F66">
										{copy.completeness}: {Number(latestCheck.dataCompleteness)}%
									</span>
								</div>
							{/if}
							{#if windows.length === 0}
								<EmptyState title={copy.emptyWindowsTitle} description={copy.emptyWindowsDescription} />
							{:else}
								<div style="display: flex; flex-direction: column; gap: 10px">
									{#each windows as window, index (window.id ?? `window-${index}`)}
										<SafetyWindowCard data={window} class={embeddedShell} />
									{/each}
								</div>
							{/if}
							<DisclaimerNote text={safety?.disclaimer} />
						{/if}
					</div>
				</div>
			</details>
		</div>
	</div>
</section>
