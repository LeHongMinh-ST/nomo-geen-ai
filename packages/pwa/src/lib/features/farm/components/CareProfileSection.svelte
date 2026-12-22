<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import type { FarmProfileSite, FarmRecordEvent } from '#lib/kernel/api';
	import { farmCopy, productionProfileCopy } from '../constants';
	import { weekLabel } from '../overview-model';
	import { eventToLogEntry } from '../profile-model';

	interface Props {
		sites: FarmProfileSite[];
		events: FarmRecordEvent[];
	}

	let { sites, events }: Props = $props();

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
	const firstEntries = 8;
	let showAll = $state(false);
	const shown = $derived(showAll ? events : events.slice(0, firstEntries));
	const logEntries = $derived(
		shown.map((event) => ({
			week: weekLabel(event.occurredAt),
			...eventToLogEntry(event, {
				...(event.unitId && unitLookup.has(event.unitId)
					? { unitName: unitLookup.get(event.unitId) }
					: {}),
				...(event.siteId && siteLookup.has(event.siteId)
					? { siteName: siteLookup.get(event.siteId) }
					: {}),
			}),
		})),
	);
	const weeks = $derived([...new Set(logEntries.map((entry) => entry.week))]);
</script>

<div>
	{#if logEntries.length === 0}
		<section
			style="margin: 0 16px 14px; padding: 16px; background: #FFFFFF; border-radius: 22px; box-shadow: 0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07)"
		>
			<p style="margin: 0; font-size: 15px; line-height: 21px; color: #10261A">{copy.emptyLogsTitle}</p>
			<p style="margin: 4px 0 0; font-size: 13px; line-height: 18px; color: #5F6F66">
				{copy.emptyLogsDescription}
			</p>
		</section>
	{/if}
	{#each weeks as week (week)}
		<h2 style="margin: 0 20px 8px; font-size: 14px; line-height: 20px; font-weight: 600; color: #5F6F66">
			{week}
		</h2>
		<ul
			aria-label={week}
			style="margin: 0 16px 14px; padding: 4px 16px; list-style: none; background: #FFFFFF; border-radius: 22px; box-shadow: 0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07)"
		>
			{#each logEntries.filter((entry) => entry.week === week) as entry, index (entry.id)}
				<li
					style="display: flex; align-items: center; gap: 12px; min-height: 62px; {index === 0
						? ''
						: 'border-top: 1px solid #EEF3EF;'}"
				>
					<span
						style="width: 40px; height: 40px; border-radius: 12px; box-shadow: inset 0 0 0 1.5px #D6EEDC; display: flex; align-items: center; justify-content: center; flex-shrink: 0; color: #1B7A34"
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
				</li>
			{/each}
		</ul>
	{/each}
	{#if events.length > shown.length}
		<button
			type="button"
			class="ng-btn"
			onclick={() => (showAll = true)}
			style="width: calc(100% - 32px); min-height: 44px; margin: 0 16px 14px; border-radius: 999px; background: #E4F5E8; color: #1B7A34; font-size: 14px; font-weight: 500; text-align: center"
		>
			{productionProfileCopy.main.showOlder(events.length - shown.length)}
		</button>
	{/if}
</div>
