<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { cn } from '#lib/utils/cn';
	import { safetyCopy } from '../constants';

	interface Props {
		adultsSafeAt?: string;
		sensitiveSafeAt?: string;
		groups?: string[];
		class?: string;
	}

	let { adultsSafeAt, sensitiveSafeAt, groups, class: className = '' }: Props = $props();

	const groupsLabel = $derived(
		(groups?.length ?? 0) > 0
			? (groups ?? []).join(', ')
			: safetyCopy.safetyWindow.defaultSensitiveGroups.join(', ')
	);
</script>

<section
	class={cn(
		'flex items-start gap-3 rounded-card border-[1.5px] border-orange-border bg-orange-50 p-3.5 text-ink',
		className
	)}
	aria-label={safetyCopy.preHarvest.sensitiveTitle}
>
	<span class="flex size-10 shrink-0 items-center justify-center rounded-pill bg-weather-icon-bg text-orange-ink">
		<Icon name="alert-circle" size={20} strokeWidth={2} />
	</span>
	<div class="flex min-w-0 flex-1 flex-col gap-1">
		<h3 class="m-0 text-15 font-semibold text-orange-ink-2">
			{safetyCopy.preHarvest.sensitiveTitle}
		</h3>
		{#if adultsSafeAt}
			<p class="m-0 type-body text-ink">
				{safetyCopy.preHarvest.sensitiveAdults(adultsSafeAt)}
			</p>
		{/if}
		{#if sensitiveSafeAt}
			<p class="m-0 type-body text-ink">
				{safetyCopy.preHarvest.sensitiveOthers(groupsLabel, sensitiveSafeAt)}
			</p>
		{:else}
			<p class="m-0 type-caption text-orange-ink-2">
				{safetyCopy.preHarvest.sensitivePending} ({groupsLabel})
			</p>
		{/if}
	</div>
</section>
