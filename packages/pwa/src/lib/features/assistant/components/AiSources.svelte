<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import type { AiSourceItem } from '../types';

	interface Props {
		sources: AiSourceItem[];
		title?: string;
		/** Lưu ý đi kèm nguồn, nằm ở chân khung. */
		note?: string;
		class?: string;
	}

	interface SourceGroup {
		key: string;
		title: string;
		subtitle?: string;
		url?: string;
		chunkIds: string[];
	}

	let { sources, title = 'Nguồn tham khảo', note, class: className = '' }: Props = $props();

	const COLLAPSED = 2;
	let expanded = $state(false);

	const grouped = $derived.by(() => {
		const groups = new Map<string, SourceGroup>();
		for (const source of sources) {
			const key =
				source.knowledgeItemId ??
				source.url ??
				`${source.title}\u0000${source.subtitle ?? ''}`;
			let group = groups.get(key);
			if (!group) {
				group = {
					key,
					title: source.title,
					...(source.subtitle ? { subtitle: source.subtitle } : {}),
					...(source.url ? { url: source.url } : {}),
					chunkIds: [],
				};
				groups.set(key, group);
			}
			if (source.chunkId && !group.chunkIds.includes(source.chunkId)) {
				group.chunkIds.push(source.chunkId);
			}
		}
		return [...groups.values()];
	});
	const shown = $derived(expanded ? grouped : grouped.slice(0, COLLAPSED));

	/** "Tên tài liệu (phần 2/3)" → tên và phần, để số phần không lấn tên. */
	function splitPart(value: string): { name: string; part: string } {
		const match = /^(.+?)\s*(\(phần \d+\/\d+\))$/iu.exec(value);
		return match ? { name: match[1], part: match[2] } : { name: value, part: '' };
	}
</script>

{#snippet sourceBody(source: SourceGroup)}
	{@const heading = splitPart(source.title)}
	<span
		class="flex size-10 shrink-0 items-center justify-center rounded-thumb bg-mint-100 text-green-700"
		aria-hidden="true"
	>
		<Icon name="nhat-ky" size={20} strokeWidth={1.8} />
	</span>
	<span class="flex min-w-0 flex-1 flex-col gap-0.5">
		<span class="line-clamp-2 text-15 leading-5 font-semibold text-ink"
			>{heading.name}{#if heading.part}{' '}<span class="text-13 font-normal text-ink-2"
					>{heading.part}</span
				>{/if}</span
		>
		{#if source.subtitle}
			<span class="type-caption text-ink-2">{source.subtitle}</span>
		{/if}
	</span>
{/snippet}

{#if grouped.length}
	<section class={`flex flex-col ${className}`} aria-label={title}>
		<div class="mb-2 flex items-center justify-between gap-2">
			<span class="text-14 font-semibold text-ink">{title}</span>
			{#if grouped.length > 1}
				<span class="text-13 text-ink-2">{grouped.length} nguồn</span>
			{/if}
		</div>
		<div class="overflow-hidden rounded-block border border-line-soft bg-white">
			<ul class="m-0 flex list-none flex-col divide-y divide-line-soft p-0">
				{#each shown as source (source.key)}
					<li data-chunk-id={source.chunkIds.join(' ')}>
						{#if source.url}
							<a
								href={source.url}
								target="_blank"
								rel="noreferrer"
								class="flex items-center gap-3 p-3 transition-colors active:bg-surface-fill"
							>
								{@render sourceBody(source)}
								<Icon
									name="chevron-right"
									size={18}
									strokeWidth={1.9}
									class="shrink-0 text-ink-3"
								/>
							</a>
						{:else}
							<div class="flex items-center gap-3 p-3">
								{@render sourceBody(source)}
							</div>
						{/if}
					</li>
				{/each}
			</ul>
			{#if grouped.length > COLLAPSED}
				<button
					type="button"
					class="min-h-11 w-full border-t border-line-soft bg-white px-3 text-14 font-medium text-green-700 active:bg-surface-fill"
					aria-expanded={expanded}
					onclick={() => (expanded = !expanded)}
				>
					{expanded ? 'Thu gọn' : `Xem thêm ${grouped.length - COLLAPSED} nguồn`}
				</button>
			{/if}
			{#if note}
				<p class="m-0 border-t border-line-soft bg-surface-tint px-3 py-2.5 type-caption text-ink-2">
					{note}
				</p>
			{/if}
		</div>
	</section>
{/if}
