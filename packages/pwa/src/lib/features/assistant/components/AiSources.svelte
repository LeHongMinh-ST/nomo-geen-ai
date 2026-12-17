<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { advisoryCopy } from '../constants';
	import type { AiSourceItem } from '../types';

	interface Props {
		sources: AiSourceItem[];
		title?: string;
		class?: string;
	}

	let { sources, title = 'Nguồn tham khảo', class: className = '' }: Props = $props();
</script>

{#if sources.length}
	<div class={`flex flex-col gap-1.5 ${className}`}>
		<span class="text-13 font-medium text-ink-2">{title}</span>
		<ul class="m-0 flex list-none flex-col gap-1.5 p-0">
			{#each sources as source (`${source.title}-${source.chunkId ?? source.url ?? ''}-${source.version ?? ''}`)}
				<li data-chunk-id={source.chunkId}>
					{#if source.url}
						<a
							href={source.url}
							target="_blank"
							rel="noreferrer"
							class="flex items-start gap-2 text-blue-600 underline-offset-2 hover:underline"
						>
							<Icon name="info" size={16} strokeWidth={1.75} class="mt-0.5 shrink-0" />
							<span class="flex flex-col gap-0.5">
								<span class="text-14 font-medium">{source.title}</span>
								{#if source.subtitle}<span class="type-caption text-ink-2">{source.subtitle}</span>{/if}
								{#if source.chunkId}
									<span class="type-caption text-ink-2">
										{advisoryCopy.history.chunkLabel}: {source.chunkId}
									</span>
								{/if}
							</span>
						</a>
					{:else}
						<span class="flex items-start gap-2 text-ink">
							<Icon name="info" size={16} strokeWidth={1.75} class="mt-0.5 shrink-0 text-ink-2" />
							<span class="flex flex-col gap-0.5">
								<span class="text-14 font-medium">{source.title}</span>
								{#if source.subtitle}<span class="type-caption text-ink-2">{source.subtitle}</span>{/if}
								{#if source.chunkId}
									<span class="type-caption text-ink-2">
										{advisoryCopy.history.chunkLabel}: {source.chunkId}
									</span>
								{/if}
							</span>
						</span>
					{/if}
				</li>
			{/each}
		</ul>
	</div>
{/if}
