<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { captureCopy } from '../constants';
	import { formatDate } from '../draft-display';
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

	interface ScheduleEntry {
		key: string;
		label: string;
		time: string;
		detail: string;
	}

	interface ScheduleDay {
		key: string;
		date: string;
		entries: ScheduleEntry[];
	}

	function splitDate(raw?: string): { date: string; time: string } {
		const text = raw?.trim();
		if (!text) return { date: '', time: '' };
		const [date = '', ...rest] = formatDate(text).split(/\s+/);
		return { date, time: rest.join(' ') };
	}

	function groupSchedule(items: DraftScheduleItem[]): ScheduleDay[] {
		const days = new Map<string, ScheduleDay>();
		items.forEach((item, index) => {
			const parsed = splitDate(item.date);
			const note = item.note?.trim() ?? '';
			const noteIsTime = /^\d{1,2}:\d{2}$/.test(note);
			const time = parsed.time || (noteIsTime ? note : '');
			const detail = note && !noteIsTime && note !== parsed.time ? note : '';
			const key = parsed.date || `undated-${index}`;
			const day = days.get(key) ?? { key, date: parsed.date, entries: [] };
			day.entries.push({ key: `${key}-${index}`, label: item.label, time, detail });
			days.set(key, day);
		});
		return [...days.values()];
	}

	const groups = $derived(groupSchedule(items));
</script>

<div class={className}>
	{#if items.length}
		<div class="flex flex-col gap-2.5">
			<div class="flex items-baseline justify-between gap-2">
				<span class="text-14 font-semibold text-ink">{title}</span>
				<span class="shrink-0 text-12 text-ink-2">
					{captureCopy.draft.scheduleCount(items.length)}
				</span>
			</div>
			<ol class="m-0 flex list-none flex-col gap-2.5 p-0">
				{#each groups as day (day.key)}
					<li class="flex flex-col gap-1">
						{#if day.date}
							<span class="flex items-center gap-1.5 text-12 font-medium text-ink-2">
								<Icon name="lich" size={14} strokeWidth={1.75} class="shrink-0 text-green-700" />
								<span class="tabular-nums">{day.date}</span>
							</span>
						{/if}
						<ul class="m-0 flex list-none flex-col gap-1 p-0">
							{#each day.entries as entry (entry.key)}
								<li class="flex items-start gap-2 text-14 leading-5">
									<span
										class="flex h-5 w-9 shrink-0 items-center text-13 font-medium tabular-nums text-green-700"
									>
										{#if entry.time}
											{entry.time}
										{:else}
											<span class="ml-1 size-1.5 rounded-pill bg-green-700" aria-hidden="true"></span>
										{/if}
									</span>
									<span class="flex min-w-0 flex-1 flex-col gap-0.5">
										<span class="text-ink">{entry.label}</span>
										{#if entry.detail}
											<span class="text-12 leading-4 text-ink-2">{entry.detail}</span>
										{/if}
									</span>
								</li>
							{/each}
						</ul>
					</li>
				{/each}
			</ol>
		</div>
	{:else}
		<p class="m-0 flex items-center gap-1.5 type-caption text-ink-2">
			<Icon name="info" size={16} strokeWidth={1.75} class="shrink-0" />
			{emptyText}
		</p>
	{/if}
</div>
