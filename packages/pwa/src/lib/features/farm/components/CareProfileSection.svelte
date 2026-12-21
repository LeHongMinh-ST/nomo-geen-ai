<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import type { FarmProfileSite, FarmRecordEvent } from '#lib/kernel/api';
	import { goto } from '$app/navigation';
	import { farmCopy, productionProfileCopy } from '../constants';
	import { eventToLogEntry } from '../profile-model';
	import ProfileContextNote from './ProfileContextNote.svelte';
	import ProfileSectionHeader from './ProfileSectionHeader.svelte';

	interface Props {
		sites: FarmProfileSite[];
		events: FarmRecordEvent[];
		number?: number;
		contextLabel?: string;
	}

	let { sites, events, number = 2, contextLabel }: Props = $props();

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

<section
	aria-labelledby="farm-care-heading"
	style="margin: 14px 16px 0; padding: 16px; background: #FFFFFF; border-radius: 22px; box-shadow: 0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07)"
>
	<ProfileSectionHeader
		id="farm-care-heading"
		{number}
		title={productionProfileCopy.sections.care}
	>
		<button
			type="button"
			class="ng-btn"
			aria-label="Ghi thêm nhật ký chăm sóc"
			onclick={() => void goto('/voice')}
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
				<path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z M19 11a7 7 0 0 1-14 0 M12 18v3" />
			</svg>Ghi thêm
		</button>
	</ProfileSectionHeader>

	<h3 style="margin: 8px 0 0; font-size: 13px; font-weight: 600; color: #5F6F66">
		{copy.logsTitle}
	</h3>

	{#if logEntries.length === 0}
		<p style="margin: 8px 0 0; font-size: 15px; line-height: 21px; color: #10261A">
			{copy.emptyLogsTitle}
		</p>
		<p style="margin: 4px 0 0; font-size: 13px; line-height: 18px; color: #5F6F66">
			{copy.emptyLogsDescription}
		</p>
	{:else}
		<div style="margin-top: 4px">
			{#each logEntries as entry, index (entry.id)}
				<div
					style="display: flex; align-items: center; gap: 12px; min-height: 62px; {index ===
					logEntries.length - 1
						? ''
						: 'border-bottom: 1px solid #EEF3EF;'}"
				>
					<span
						style="width: 40px; height: 40px; border-radius: 12px; background: #FFFFFF; box-shadow: inset 0 0 0 1.5px #D6EEDC; display: flex; align-items: center; justify-content: center; flex-shrink: 0; color: #1B7A34"
					>
						<Icon name={farmCopy.journal.kindIcons[entry.kind]} size={20} strokeWidth={1.8} />
					</span>
					<span style="display: flex; flex: 1; min-width: 0; flex-direction: column">
						<b style="font-size: 16px; line-height: 22px; font-weight: 500; color: #10261A">
							<span>{entry.title}</span>{#if entry.targetName}{' · '}<span>{entry.targetName}</span>{/if}
						</b>
						<span style="font-size: 13px; line-height: 18px; color: #5F6F66">
							<span>{entry.occurredAtLabel}</span>{#if entry.detail}{' · '}<span>{entry.detail}</span>{/if}
						</span>
					</span>
				</div>
			{/each}
		</div>
	{/if}

	<ProfileContextNote label={contextLabel} />
</section>
