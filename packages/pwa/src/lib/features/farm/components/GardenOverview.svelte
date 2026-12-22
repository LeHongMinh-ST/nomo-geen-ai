<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import type { FarmProfileResponse, FarmProfileSite, FarmProfileUnit } from '#lib/kernel/api';
	import { goto } from '$app/navigation';
	import { productionProfileCopy } from '../constants';
	import {
		activeUnitsOf,
		artKindOf,
		eventsOfSite,
		type FarmView,
		growthHeadline,
		healthStat,
		latestCaseOf,
		nextStepOf,
		swipedSite,
	} from '../overview-model';
	import {
		areaLabel,
		type BadgeTone,
		eventToLogEntry,
		formatDateTimeLabel,
		formatFarmNumber,
		profilePlanTaskToTodayTask,
		vietnamDateKey,
	} from '../profile-model';
	import type { TodayTask } from '../types';
	import GardenScene from './GardenScene.svelte';
	import GrowthTimeline from './GrowthTimeline.svelte';
	import MenuRow from './MenuRow.svelte';
	import SitePicker from './SitePicker.svelte';
	import SpeciesThumb from './SpeciesThumb.svelte';

	interface Props {
		profile: FarmProfileResponse;
		site: FarmProfileSite | null;
		unit: FarmProfileUnit | null;
		userName: string;
		locationLabel: string;
		busy?: boolean;
		onSelectSite: (site: FarmProfileSite) => void;
		onSelectUnit: (unit: FarmProfileUnit) => void;
		onOpen: (view: FarmView) => void;
		onCompleteTask: (task: TodayTask) => void;
		onMakePlan: () => void;
		onDeclareGarden: () => void;
	}

	let {
		profile,
		site,
		unit,
		userName,
		locationLabel,
		busy = false,
		onSelectSite,
		onSelectUnit,
		onOpen,
		onCompleteTask,
		onMakePlan,
		onDeclareGarden
	}: Props = $props();

	const copy = productionProfileCopy.main;
	const toneColor: Record<BadgeTone, string> = {
		safe: '#1B7A34',
		warn: '#9A5B00',
		danger: '#B42318',
		info: '#0A6FC2',
		neutral: '#10261A',
	};

	const units = $derived(activeUnitsOf(site));
	const art = $derived(artKindOf(unit));
	const growth = $derived(profile.growth?.find((item) => item.unitId === unit?.id));
	const headline = $derived(unit ? growthHeadline(unit, growth) : null);
	const health = $derived(unit ? latestCaseOf(profile.health, unit) : undefined);
	const healthView = $derived(healthStat(health));
	const nextTask = $derived(profile.plan.tasks.find((task) => task.unitId === unit?.id));
	const task = $derived(nextTask ? profilePlanTaskToTodayTask(nextTask) : null);
	const overdue = $derived(
		nextTask !== undefined && nextTask.dueOn.slice(0, 10) < vietnamDateKey(new Date()),
	);
	const step = $derived(
		nextStepOf({
			...(nextTask ? { dueOn: nextTask.dueOn } : {}),
			sick: healthView.sick,
			canPlan: growth?.canPlan === true,
		}),
	);
	const harvested = $derived(
		(profile.harvest?.units ?? [])
			.find((item) => item.unitId === unit?.id)
			?.totals.map(
				(total) => `${total.approx ? '~' : ''}${formatFarmNumber(total.quantity)} ${total.unit}`,
			)
			.join(' + ') ?? '',
	);
	const rating = $derived(profile.safety.standards?.find((item) => item.unitId === unit?.id));
	const lastEvent = $derived.by(() => {
		const event = eventsOfSite(profile.care, site)[0];
		return event ? eventToLogEntry(event, {}) : null;
	});
	const siteUnitIds = $derived(new Set((site?.units ?? []).map((item) => item.id)));
	const siteTask = $derived.by(() => {
		const found = profile.plan.tasks.find((item) => siteUnitIds.has(item.unitId));
		return found ? profilePlanTaskToTodayTask(found) : null;
	});

	let touch: { x: number; y: number } | null = null;
	function ontouchstart(event: TouchEvent): void {
		const start = event.touches[0];
		// Rows that scroll sideways themselves, and pinches, are not a change of place.
		const other =
			event.touches.length > 1 || (event.target as Element).closest('fieldset') !== null;
		touch = !start || other ? null : { x: start.clientX, y: start.clientY };
	}
	function ontouchend(event: TouchEvent): void {
		const end = event.changedTouches[0];
		if (!touch || !end) return;
		const moved = { x: end.clientX - touch.x, y: end.clientY - touch.y };
		touch = null;
		const next = swipedSite(profile.sites, site?.id, moved);
		if (next) onSelectSite(next);
	}

	const stats = $derived<{ view: FarmView; label: string; value: string; color: string }[]>([
		{
			view: 'health',
			label: copy.health,
			value: healthView.label,
			color: toneColor[healthView.tone],
		},
		{
			view: 'product',
			label: copy.harvested,
			value: harvested || copy.notHarvested,
			color: toneColor.neutral,
		},
		{
			view: 'product',
			label: copy.vietGap,
			value: rating ? copy.passed(rating.passed, rating.total) : copy.notRated,
			color: !rating
				? toneColor.neutral
				: rating.passed === rating.total
					? toneColor.safe
					: toneColor.warn,
		},
	]);
	const rows = $derived<{ view: FarmView; icon: 'nhat-ky' | 'lich'; title: string; note: string }[]>([
		{
			view: 'care',
			icon: 'nhat-ky',
			title: productionProfileCopy.sections.care,
			note: lastEvent
				? `${lastEvent.title} · ${lastEvent.occurredAtLabel}`
				: productionProfileCopy.care.emptyLogsTitle,
		},
		{
			view: 'plan',
			icon: 'lich',
			title: copy.planTitle,
			note: siteTask ? copy.planNext(siteTask.title, siteTask.timeLabel) : copy.planEmpty,
		},
	]);
</script>

{#snippet stepCard(note: string, title: string, action: string, onclick: () => void, warn = false)}
	<div
		style="margin: 12px 0; padding: 10px 10px 10px 16px; border-radius: 20px; background: {warn
			? '#FFF6E0'
			: '#EAF6EC'}; display: flex; align-items: center; gap: 12px"
	>
		<span style="flex: 1; min-width: 0; display: flex; flex-direction: column">
			<span style="font-size: 14px; line-height: 19px; color: {warn ? '#7A5200' : '#1B7A34'}">{note}</span>
			<b style="font-size: 16px; line-height: 21px; font-weight: 600">{title}</b>
		</span>
		<button
			type="button"
			class="ng-btn"
			disabled={busy}
			aria-label={title.startsWith(action) ? title : `${action}: ${title}`}
			{onclick}
			style="min-height: 46px; padding: 0 18px; border-radius: 999px; background: #1E8B3C; color: #FFFFFF; font-size: 15px; font-weight: 500; white-space: nowrap; flex-shrink: 0"
		>
			{action}
		</button>
	</div>
{/snippet}

<!-- Swiping is a shortcut; the picker in the header does the same with a tap or a keyboard. -->
<div role="presentation" style="touch-action: pan-y" {ontouchstart} {ontouchend}>
<header style="position: relative; height: {site ? 306 : 262}px; overflow: hidden">
	<GardenScene kind={art} />
	<div style="position: relative; padding: max(20px, env(safe-area-inset-top, 0px)) 0 0">
		<div style="display: flex; align-items: center; justify-content: space-between; padding: 0 16px 0 20px">
			<button
				type="button"
				class="ng-btn"
				aria-label="Thông tin cá nhân: {userName}"
				onclick={() => void goto('/profile/info')}
				style="min-height: 44px; min-width: 0; display: flex; align-items: center; gap: 10px"
			>
				<span
					aria-hidden="true"
					style="width: 40px; height: 40px; flex-shrink: 0; border-radius: 999px; background: #FFFFFF; color: #1B7A34; font-size: 18px; font-weight: 600; display: flex; align-items: center; justify-content: center"
				>
					{userName.charAt(0).toUpperCase()}
				</span>
				<span style="min-width: 0; display: flex; flex-direction: column; text-align: left">
					<span style="font-size: 16px; line-height: 21px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{userName}</span>
					{#if profile.farm}
						<span style="font-size: 13px; line-height: 17px; color: #3F5560; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{profile.farm.displayName}</span>
					{/if}
				</span>
			</button>
			<button
				type="button"
				class="ng-btn"
				aria-label={copy.addSite}
				onclick={() => void goto('/voice')}
				style="width: 44px; height: 44px; flex-shrink: 0; border-radius: 999px; background: #FFFFFF; color: #1B7A34; display: flex; align-items: center; justify-content: center"
			>
				<Icon name="plus" size={22} />
			</button>
		</div>
		{#if site}
			<SitePicker sites={profile.sites} selectedId={site.id} onSelect={onSelectSite} />
		{/if}
		{#if profile.farm}
			<button
				type="button"
				class="ng-btn"
				aria-label={copy.openGarden}
				onclick={() => onOpen('garden')}
				style="min-height: 44px; margin-top: 6px; padding: 0 20px; max-width: 250px; display: flex; align-items: center; gap: 4px; text-align: left; color: #3F5560"
			>
				<span style="min-width: 0; font-size: 14px; line-height: 18px">
					{[
						site?.areaM2 ? areaLabel(site.areaM2, site.areaPrecision === 'APPROX') : '',
						locationLabel
					]
						.filter(Boolean)
						.join(', ')}
				</span>
				<Icon name="chevron-right" size={18} />
			</button>
		{/if}
	</div>
</header>

<section
	style="position: relative; margin-top: -26px; padding: 18px 20px 0; background: #FFFFFF; border-radius: 28px 28px 0 0"
	aria-label={site?.name ?? productionProfileCopy.sections.garden}
>
	{#if units.length > 1}
		<fieldset
			aria-label={copy.units}
			style="margin: -4px -20px 8px; padding: 0 20px; border: 0; min-width: 0; display: flex; gap: 8px; overflow-x: auto; scrollbar-width: none"
		>
			{#each units as item (item.id)}
				{@const active = item.id === unit?.id}
				<button
					type="button"
					class="ng-btn"
					aria-pressed={active}
					onclick={() => onSelectUnit(item)}
					style="min-height: 44px; padding: 0 14px 0 5px; border-radius: 999px; flex-shrink: 0; display: flex; align-items: center; gap: 8px; white-space: nowrap; font-size: 14px; {active
						? 'background: #E4F5E8; color: #1B7A34; font-weight: 600'
						: 'background: #F1F5F2; color: #3F5560'}"
				>
					<SpeciesThumb kind={artKindOf(item)} size={34} />
					{item.speciesLabel}
				</button>
			{/each}
		</fieldset>
	{/if}

	{#if !profile.farm}
		<h2 style="margin: 0; font-size: 20px; line-height: 27px; font-weight: 600">
			{productionProfileCopy.garden.emptyTitle}
		</h2>
		{@render stepCard(
			copy.noUnitHint,
			productionProfileCopy.garden.declare,
			productionProfileCopy.garden.declareAction,
			onDeclareGarden
		)}
	{:else if !unit || !headline}
		<h2 style="margin: 0; font-size: 20px; line-height: 27px; font-weight: 600">
			{site ? copy.noUnit : productionProfileCopy.care.emptySitesTitle}
		</h2>
		{@render stepCard(
			copy.noUnitHint,
			copy.declareUnit,
			productionProfileCopy.garden.declareAction,
			() => void goto('/voice')
		)}
	{:else}
		<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 12px">
			<h2 style="margin: 0; font-size: 20px; line-height: 27px; font-weight: 600">{headline.title}</h2>
			<span style="font-size: 14px; color: #3F5560; text-align: right">{headline.note}</span>
		</div>
		{#if growth?.growth}
			<GrowthTimeline {growth} kind={art} />
		{:else if growth && growth.ageDays >= 0}
			<p style="margin: 6px 0 0; font-size: 14px; color: #5F6F66">
				{productionProfileCopy.growth.noTemplate}
			</p>
		{/if}

		{#if (step === 'task-due' || step === 'task-later') && task}
			{@const note = overdue ? copy.overdue(task.timeLabel) : task.timeLabel}
			{#if step === 'task-due' && !task.safetyRequired}
				{@render stepCard(
					note,
					task.title,
					task.action === 'harvest' ? copy.recordHarvest : copy.done,
					() => onCompleteTask(task),
					overdue
				)}
			{:else}
				{@render stepCard(note, task.title, copy.viewTask, () => onOpen('plan'), overdue)}
			{/if}
		{:else if step === 'rescan' && health?.primaryCandidate}
			{@render stepCard(
				copy.foundOn(
					health.primaryCandidate.label,
					formatDateTimeLabel(health.completedAt ?? health.createdAt).slice(0, 5)
				),
				copy.rescanTitle,
				copy.rescan,
				() => void goto('/capture'),
				true
			)}
		{:else if step === 'make-plan'}
			{@render stepCard(
				copy.makePlanTitle,
				productionProfileCopy.growth.makePlanLabel(unit.speciesLabel),
				copy.makePlan,
				onMakePlan
			)}
		{/if}

		<div style="margin-top: 14px; display: grid; grid-template-columns: repeat(3, 1fr); border-bottom: 1px solid #EEF3EF">
			{#each stats as stat, index (stat.label)}
				<button
					type="button"
					class="ng-btn"
					onclick={() => onOpen(stat.view)}
					style="min-width: 0; padding: 2px 4px 10px {index === 0
						? 0
						: 14}px; display: flex; flex-direction: column; text-align: left; {index === 0
						? ''
						: 'border-left: 1px solid #EEF3EF'}"
				>
					<b style="font-size: 17px; line-height: 24px; font-weight: 600; color: {stat.color}">{stat.value}</b>
					<span style="font-size: 13px; line-height: 18px; color: #5F6F66">{stat.label}</span>
				</button>
			{/each}
		</div>
	{/if}

	{#each rows as row, index (row.view)}
		<MenuRow
			icon={row.icon}
			title={row.title}
			note={row.note}
			divider={index > 0}
			onclick={() => onOpen(row.view)}
		/>
	{/each}
</section>
</div>
