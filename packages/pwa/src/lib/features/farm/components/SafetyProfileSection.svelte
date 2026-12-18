<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import {
		DisclaimerNote,
		SafetyWindowCard,
		VietGapAssessment,
		type VietGapUnit,
	} from '#lib/features/safety';
	import type { FarmProfileSafetyBlock, SafetyStatusResponse } from '#lib/kernel/api';
	import { productionProfileCopy } from '../constants';
	import {
		safetyGroupLabel,
		safetyProfileGroups,
		safetyVerdictLabel,
		safetyWindowToData,
	} from '../profile-model';

	interface Props {
		safety?: FarmProfileSafetyBlock;
		status?: SafetyStatusResponse;
		loading?: boolean;
		error?: string;
		unitNames?: Map<string, string>;
		units?: VietGapUnit[];
		onRetry?: () => void;
	}

	let {
		safety,
		status,
		loading = false,
		error,
		unitNames = new Map<string, string>(),
		units = [],
		onRetry,
	}: Props = $props();

	const copy = productionProfileCopy.safety;
	const groups = $derived(safetyProfileGroups(safety?.profile ?? null));
	const windows = $derived(
		(status?.windows ?? []).map((window) =>
			safetyWindowToData(window, unitNames.get(window.unitId)),
		),
	);
</script>

<section class="flex flex-col gap-3" aria-labelledby="farm-safety-heading">
	<div class="flex items-center gap-2.5">
		<span
			class="flex size-10 shrink-0 items-center justify-center rounded-icon-tile border border-divider bg-mint-50 text-green-700"
		>
			<Icon name="an-toan" size={21} strokeWidth={1.75} />
		</span>
		<h2 id="farm-safety-heading" class="type-section m-0 text-ink">
			{productionProfileCopy.sections.safety}
		</h2>
	</div>

	<div class="flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4">
		<h3 class="type-card-title m-0 text-ink">{copy.profileTitle}</h3>
		{#if groups.length === 0}
			<p class="m-0 type-caption text-ink-2">{copy.noProfile}</p>
		{:else}
			<ul class="m-0 flex list-none flex-wrap gap-2 p-0">
				{#each groups as group (group)}
					<li>
						<Badge tone="info" compact showIcon={false}>{safetyGroupLabel(group)}</Badge>
					</li>
				{/each}
			</ul>
		{/if}

		<h3 class="type-card-title m-0 text-ink">{copy.windowsTitle}</h3>
		{#if loading}
			<div class="flex flex-col gap-2" role="status">
				<Skeleton class="h-16 w-full rounded-block" />
				<p class="m-0 type-caption text-ink-2">{copy.loading}</p>
			</div>
		{:else if error}
			<InlineBanner
				tone="danger"
				title={copy.errorTitle}
				description={error}
				actionLabel={onRetry ? 'Thử lại' : undefined}
				onAction={onRetry}
			/>
		{:else if status}
			<div class="flex flex-col gap-2 rounded-block border border-line-soft bg-surface-tint p-3">
				<span class="type-caption text-ink-2">{copy.verdictLabel}</span>
				<span class="text-15 font-semibold text-ink">{safetyVerdictLabel(status)}</span>
				<span class="type-caption text-ink-2">
					{copy.completeness}: {status.dataCompleteness}%
				</span>
			</div>
			{#if windows.length === 0}
				<EmptyState title={copy.emptyWindowsTitle} description={copy.emptyWindowsDescription} />
			{:else}
				<div class="flex flex-col gap-3">
					{#each windows as window (window.id)}
						<SafetyWindowCard data={window} />
					{/each}
				</div>
			{/if}
			<DisclaimerNote text={status.disclaimer} />
		{:else}
			<EmptyState title={copy.emptyWindowsTitle} description={copy.emptyWindowsDescription} />
			<DisclaimerNote />
		{/if}
		<p class="m-0 type-caption text-ink-2">{copy.backendNote}</p>
	</div>

	<VietGapAssessment {units} />
</section>
