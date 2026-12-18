<script lang="ts">
	import { InlineBanner } from '#lib/components';
	import { offlineDataBannerCopy } from './constants';
	import { formatOfflineCacheTime } from './offline-cache.svelte';

	interface Props {
		label: string;
		updatedAt: number;
		class?: string;
	}

	let { label, updatedAt, class: className = '' }: Props = $props();
	const title = offlineDataBannerCopy.title;
	const timeLabel = $derived(formatOfflineCacheTime(updatedAt));
	const description = $derived(offlineDataBannerCopy.description(label, timeLabel));
</script>

<InlineBanner tone="info" icon="clock" {title} {description} class={className} />
