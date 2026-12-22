<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import type { IconName } from '#lib/icons/paths';
	import { cn } from '#lib/utils/cn';
	import { captureCopy } from '../constants';
	import type { DraftDisplayRow } from '../types';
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
	// One quiet tag per group says how the user gave the information.
	const userSource = $derived(
		row.fieldLines
			.map((line) => line.provenance?.source)
			.find((source) => source && !['default', 'context', 'user_skip'].includes(source))
	);
</script>

{#snippet rowContent()}
	<span
		class="flex size-9 shrink-0 items-center justify-center rounded-block bg-mint-50 text-green-700"
		aria-hidden="true"
	>
		<Icon name={icon} size={20} strokeWidth={1.75} />
	</span>
	<span class="flex min-w-0 flex-1 flex-col gap-2">
		<span class="flex min-h-9 items-center gap-2">
			<span class="text-16 font-semibold text-ink">{row.entityLabel}</span>
			{#if userSource}
				<FieldProvenanceBadge source={userSource} />
			{/if}
			{#if editable && onedit}
				<Icon name="chevron-right" size={18} strokeWidth={1.75} class="ml-auto shrink-0 text-ink-2" />
			{/if}
		</span>
		<span class="flex flex-col gap-2">
			{#each row.fieldLines as line (line.key)}
				<span class="flex flex-col gap-0.5">
					<span class="flex items-start justify-between gap-2">
						<span class="flex min-w-0 flex-1 gap-2 text-15 leading-[21px]">
							{#if line.label}
								<span class="w-[92px] shrink-0 text-ink-2">{line.label}<span class="sr-only">: </span></span>
							{/if}
							<span class="min-w-0 flex-1 break-words font-medium text-ink">{line.value}</span>
						</span>
						{#if line.provenance?.source === 'default' && line.provenance.status !== 'confirmed'}
							<span class="shrink-0 text-12 leading-[21px] text-ink-2">
								{captureCopy.provenance.autoFilled}
							</span>
						{:else if line.provenance}
							<FieldProvenanceBadge status={line.provenance.status} class="shrink-0" />
						{/if}
					</span>
					{#if line.previousText}
						<span class="type-caption text-ink-2">{line.previousText}</span>
					{/if}
				</span>
			{/each}
		</span>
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
{/snippet}

{#if editable && onedit}
	<button
		type="button"
		class={cn(
			'flex w-full items-start gap-3 bg-white py-3.5 text-left text-ink transition-colors active:bg-mint-50',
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
		class={cn('flex items-start gap-3 bg-white py-3.5 text-ink', errors.length && 'bg-red-50', className)}
	>
		{@render rowContent()}
	</div>
{/if}
