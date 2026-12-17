<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import { cn } from '#lib/utils/cn';
	import { cameraCopy } from '../constants';
	import type { UnknownProductVariant } from '../types';

	interface Props {
		variant?: UnknownProductVariant;
		title?: string;
		detail?: string;
		class?: string;
	}

	let {
		variant = 'unclear',
		title,
		detail,
		class: className = ''
	}: Props = $props();

	const preset = $derived.by(() => {
		switch (variant) {
			case 'no-catalog':
				return {
					title: cameraCopy.label.unknown.noCatalogTitle,
					detail: cameraCopy.label.unknown.noCatalogDetail
				};
			case 'low-confidence':
				return {
					title: cameraCopy.label.unknown.lowConfidenceTitle,
					detail: cameraCopy.label.unknown.lowConfidenceDetail
				};
			default:
				return {
					title: cameraCopy.label.unknown.unclearTitle,
					detail: cameraCopy.label.unknown.unclearDetail
				};
		}
	});

	const resolvedTitle = $derived(title ?? preset.title);
	const resolvedDetail = $derived(detail ?? preset.detail);
</script>

<section aria-label={cameraCopy.label.unknown.noticeLabel} class={cn(className)}>
	<InlineBanner tone="warn" title={resolvedTitle} description={resolvedDetail}>
		{#snippet children()}
			<Badge tone="warn" compact>{cameraCopy.label.maxLevelB}</Badge>
		{/snippet}
	</InlineBanner>
</section>
