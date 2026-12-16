<script lang="ts">
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import type { BannerTone } from '#lib/components/types';

	interface Props {
		tone?: BannerTone;
		message: string;
		detail?: string;
		actionLabel?: string;
		onAction?: () => void;
		class?: string;
	}

	let {
		tone = 'info',
		message,
		detail,
		actionLabel,
		onAction,
		class: className = ''
	}: Props = $props();
</script>

<InlineBanner
	{tone}
	title={message}
	description={detail}
	{actionLabel}
	onAction={onAction}
	class={className}
/>
