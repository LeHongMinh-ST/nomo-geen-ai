<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { cn } from '#lib/utils/cn';
	import { cameraCopy } from '../constants';
	import type { ImageQualityIssue } from '../types';

	interface Props {
		previewUrl?: string;
		previewAlt?: string;
		issues?: ImageQualityIssue[];
		checking?: boolean;
		disabled?: boolean;
		error?: string;
		onRetake?: () => void;
		onConfirm?: () => void;
		onGallery?: () => void;
		class?: string;
	}

	let {
		previewUrl,
		previewAlt,
		issues = [],
		checking = false,
		disabled = false,
		error,
		onRetake,
		onConfirm,
		onGallery,
		class: className = ''
	}: Props = $props();

	const issueList = $derived.by(() => {
		const seen = new Set<ImageQualityIssue>();
		const result: ImageQualityIssue[] = [];
		for (const issue of issues) {
			if (!seen.has(issue)) {
				seen.add(issue);
				result.push(issue);
			}
		}
		return result;
	});
	const hasIssues = $derived(issueList.length > 0);
	const hasImage = $derived(Boolean(previewUrl));
	const showEmpty = $derived(!checking && !error && !hasImage);
	const busy = $derived(checking || disabled);
</script>

<article
	aria-busy={checking || undefined}
	class={cn(
		'flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4 text-ink',
		className
	)}
>
	<header class="flex items-center justify-between gap-2">
		<h3 class="type-card-title m-0 text-ink">{cameraCopy.quality.title}</h3>
		{#if !checking && !error && hasImage}
			{#if hasIssues}
				<Badge tone="warn" compact>{cameraCopy.quality.issuesTitle}</Badge>
			{:else}
				<Badge tone="safe" compact>{cameraCopy.quality.goodTitle}</Badge>
			{/if}
		{/if}
	</header>

	{#if checking}
		<div class="flex flex-col gap-3" role="status">
			<Skeleton class="h-48 w-full rounded-thumb-lg" />
			<div class="flex flex-col gap-1.5">
				<Skeleton class="h-4 w-3/4" />
				<Skeleton class="h-4 w-1/2" />
			</div>
			<p class="m-0 type-body text-ink-2">{cameraCopy.quality.checkingTitle}</p>
			<p class="m-0 type-caption text-ink-2">{cameraCopy.quality.checkingDetail}</p>
		</div>
	{:else if error}
		<InlineBanner
			tone="danger"
			title={cameraCopy.quality.errorTitle}
			description={error}
			actionLabel={onRetake ? cameraCopy.common.retry : undefined}
			onAction={onRetake}
		/>
		{#if onGallery}
			<Button variant="tonal-blue" size="m" full disabled={disabled} onclick={onGallery}>
				{cameraCopy.quality.gallery}
			</Button>
		{/if}
	{:else if showEmpty}
		<div
			class="flex min-h-48 flex-col items-center justify-center gap-2 rounded-thumb-lg bg-gradient-camera p-4 text-center text-white"
		>
			<span class="flex size-14 items-center justify-center rounded-pill bg-black/35">
				<Icon name="camera" size={26} strokeWidth={1.5} class="text-white" />
			</span>
			<p class="m-0 text-17 font-semibold text-white">{cameraCopy.quality.emptyTitle}</p>
			<p class="m-0 text-13 leading-[18px] text-white/85">{cameraCopy.quality.emptyDetail}</p>
		</div>
		{#if onGallery || onRetake}
			<Button variant="primary" size="l" full disabled={disabled} onclick={onGallery ?? onRetake}>
				{cameraCopy.quality.pickImage}
			</Button>
		{/if}
	{:else}
		{#if hasImage}
			<img
				src={previewUrl}
				alt={previewAlt ?? cameraCopy.quality.reviewAlt}
				class="h-48 w-full rounded-thumb-lg object-cover"
			/>
		{:else}
			<div
				class="flex h-48 w-full items-center justify-center rounded-thumb-lg bg-gradient-camera"
				aria-hidden="true"
			>
				<Icon name="camera" size={34} strokeWidth={1.25} class="text-white/50" />
			</div>
		{/if}

		{#if hasIssues}
			<InlineBanner
				tone="warn"
				title={cameraCopy.quality.issuesTitle}
				description={cameraCopy.quality.issuesHint}
			/>
			<ul class="m-0 flex list-none flex-wrap gap-2 p-0">
				{#each issueList as issue (issue)}
					<li
						class="inline-flex items-center gap-1.5 rounded-pill bg-yellow-50 px-3 py-1.5 text-13 font-medium text-yellow-ink"
					>
						<Icon name="alert-dot" size={15} strokeWidth={2.25} class="shrink-0" />
						{cameraCopy.quality.issueLabels[issue]}
					</li>
				{/each}
			</ul>
		{:else}
			<InlineBanner
				tone="safe"
				title={cameraCopy.quality.goodTitle}
				description={cameraCopy.quality.goodDetail}
			/>
		{/if}

		<div class="flex flex-col gap-2">
			{#if hasIssues}
				<Button variant="primary" size="l" full disabled={busy} onclick={onRetake}>
					{cameraCopy.quality.retake}
				</Button>
				<Button variant="tonal-green" size="m" full disabled={busy} onclick={onConfirm}>
					{cameraCopy.quality.confirm}
				</Button>
			{:else}
				<Button variant="primary" size="l" full disabled={busy} onclick={onConfirm}>
					{cameraCopy.quality.confirm}
				</Button>
				<Button variant="tonal-green" size="m" full disabled={busy} onclick={onRetake}>
					{cameraCopy.quality.retake}
				</Button>
			{/if}
			{#if onGallery}
				<Button variant="tonal-blue" size="m" full disabled={busy} onclick={onGallery}>
					{cameraCopy.quality.gallery}
				</Button>
			{/if}
		</div>
	{/if}
</article>
