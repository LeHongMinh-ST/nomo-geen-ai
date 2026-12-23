<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import type { IconName } from '#lib/icons/paths';
	import { cn } from '#lib/utils/cn';
	import { captureCopy } from '../constants';
	import type { DraftDisplayLine, DraftDisplayRow } from '../types';
	import FieldProvenanceBadge from './FieldProvenanceBadge.svelte';

	interface Props {
		row: DraftDisplayRow;
		editable?: boolean;
		errors?: string[];
		onedit?: (bundleIndex: number) => void;
		class?: string;
	}

	let { row, editable = true, errors = [], onedit, class: className = '' }: Props = $props();

	const ENTITY_ICONS: Record<string, IconName> = {
		SITE: 'nha-vuon',
		PRODUCTION_UNIT: 'trong-trot',
		EVENT_LOG: 'nhat-ky',
		CARE_PLAN: 'lich',
		REMINDER: 'lich',
		HARVEST: 'can',
		FARM: 'nha-vuon',
		FARM_PROFILE: 'nha-vuon',
		HOUSEHOLD_PROFILE: 'cai-dat',
	};
	const icon = $derived(ENTITY_ICONS[row.entityType] ?? 'nhat-ky');
	/** The fact that names a group; it reads as the row title, best first. */
	const LEAD_KEYS = ['name', 'speciesLabel', 'speciesId', 'species_id', 'eventType', 'event_type'];
	/** Values that say what they are without a label. */
	const PLAIN_KEYS: Record<string, true> = {
		siteType: true,
		areaM2: true,
		area_m2: true,
		unitLabel: true,
		occurredAt: true,
		date: true,
	};
	const UNKNOWN_VALUES = ['?', captureCopy.draftDisplay.notProvided, captureCopy.draftDisplay.emptyValue];

	function speaksForItself(line: DraftDisplayLine): boolean {
		return !line.previousText && !UNKNOWN_VALUES.includes(line.value);
	}

	const lead = $derived(
		LEAD_KEYS.map((key) => row.fieldLines.find((line) => line.key === key)).find(
			(line) => line && speaksForItself(line)
		)
	);
	const rest = $derived(
		row.fieldLines.filter(
			(line) =>
				line !== lead &&
				// "Luống Cải ngọt" already says it is a "Luống".
				!(
					line.key === 'siteType' &&
					lead?.value.toLowerCase().startsWith(line.value.toLowerCase())
				)
		)
	);
	const plain = $derived(rest.filter((line) => PLAIN_KEYS[line.key] && speaksForItself(line)));
	const note = $derived(rest.find((line) => line.key === 'note' && speaksForItself(line)));
	const labelled = $derived(rest.filter((line) => line !== note && !plain.includes(line)));
</script>

{#snippet flag(line: DraftDisplayLine)}
	{#if line.provenance?.source === 'default' && line.provenance.status !== 'confirmed'}
		<span class="ml-1.5 text-12 font-normal text-ink-2">{captureCopy.provenance.autoFilled}</span>
	{:else if line.provenance}
		<FieldProvenanceBadge status={line.provenance.status} class="ml-1.5 empty:hidden" />
	{/if}
{/snippet}

{#snippet unlabelled(line: DraftDisplayLine)}
	<span><span class="sr-only">{`${line.label}: `}</span>{line.value}</span>{@render flag(line)}
{/snippet}

{#snippet rowContent()}
	<span
		class="flex size-9 shrink-0 items-center justify-center rounded-block bg-mint-50 text-green-700"
		aria-hidden="true"
	>
		<Icon name={icon} size={20} strokeWidth={1.75} />
	</span>
	<span class="flex min-w-0 flex-1 flex-col gap-0.5 break-words">
		{#if lead}
			<span class="type-caption text-ink-2">{row.entityLabel}</span>
			<span class="text-16 font-semibold text-ink">{@render unlabelled(lead)}</span>
		{:else}
			<span class="text-16 font-semibold text-ink">{row.entityLabel}</span>
		{/if}
		{#if plain.length}
			<span class="flex flex-wrap text-14 text-ink">
				{#each plain as line, index (line.key)}
					<span>
						{#if index > 0}<span class="px-1.5 text-ink-2" aria-hidden="true">·</span>{/if}
						{@render unlabelled(line)}
					</span>
				{/each}
			</span>
		{/if}
		{#each labelled as line (line.key)}
			<span class="flex items-baseline text-14">
				<span class="flex min-w-0 gap-2">
					{#if line.label}
						<span class={cn('shrink-0 text-ink-2', labelled.length > 2 && 'w-24')}>
							{line.label}<span class="sr-only">: </span>
						</span>
					{/if}
					<span class="min-w-0 text-ink">{line.value}</span>
				</span>
				{@render flag(line)}
			</span>
			{#if line.previousText}
				<span class={cn('type-caption text-ink-2', labelled.length > 2 && 'pl-26')}>{line.previousText}</span>
			{/if}
		{/each}
		{#if note}
			<span class="line-clamp-2 text-14 text-ink-2">{@render unlabelled(note)}</span>
		{/if}
		{#if errors.length}
			<span class="flex flex-col gap-0.5 type-caption text-red-ink" role="alert">
				{#each errors as error (error)}
					<span class="flex items-start gap-1">
						<Icon name="alert-circle" size={14} strokeWidth={2} class="mt-0.5 shrink-0" />
						{error}
					</span>
				{/each}
			</span>
		{/if}
	</span>
	{#if editable && onedit}
		<Icon name="chevron-right" size={18} strokeWidth={1.75} class="shrink-0 self-center text-ink-2" />
	{/if}
{/snippet}

{#if editable && onedit}
	<button
		type="button"
		class={cn(
			'flex w-full items-start gap-3 bg-white py-3 last:pb-0 text-left text-ink transition-colors active:bg-mint-50',
			errors.length && 'bg-red-50',
			className
		)}
		aria-label={captureCopy.draft.rowEditAria(row.entityLabel)}
		onclick={() => onedit(row.bundleIndex)}
	>
		{@render rowContent()}
	</button>
{:else}
	<div
		class={cn('flex items-start gap-3 bg-white py-3 last:pb-0 text-ink', errors.length && 'bg-red-50', className)}
	>
		{@render rowContent()}
	</div>
{/if}
