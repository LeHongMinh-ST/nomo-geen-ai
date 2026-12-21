<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { captureCopy } from '../constants';
	import type { DraftScheduleItem } from '../types';

	interface Props {
		items?: DraftScheduleItem[];
		title?: string;
		emptyText?: string;
		class?: string;
	}

	let {
		items = [],
		title = captureCopy.draft.scheduleTitle,
		emptyText = captureCopy.draft.scheduleEmpty,
		class: className = ''
	}: Props = $props();
</script>

<div class={className}>
	{#if items.length}
		<div class="flex flex-col gap-1.5">
			<span class="text-14 font-medium text-ink">{title}</span>
			<ul class="m-0 flex list-none flex-col gap-1.5 p-0">
				{#each items as item (item.label)}
					<li class="flex items-start gap-2 type-caption text-ink-2">
						<Icon name="lich" size={16} strokeWidth={1.75} class="mt-0.5 shrink-0 text-green-700" />
						<span class="flex flex-col gap-0.5">
							<span class="text-ink">{item.label}</span>
							{#if item.date || item.note}
								<span>{[item.date, item.note].filter(Boolean).join(' · ')}</span>
							{/if}
						</span>
					</li>
				{/each}
			</ul>
		</div>
	{:else}
		<p class="m-0 flex items-center gap-1.5 type-caption text-ink-2">
			<Icon name="info" size={16} strokeWidth={1.75} class="shrink-0" />
			{emptyText}
		</p>
	{/if}
</div>
