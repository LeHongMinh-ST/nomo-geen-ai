<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { cn } from '#lib/utils/cn';
	import { safetyCopy } from '../constants';
	import type { RuleCheckItem } from '../types';

	interface Props {
		items?: RuleCheckItem[];
		title?: string;
		loading?: boolean;
		error?: string;
		emptyText?: string;
		disabled?: boolean;
		class?: string;
	}

	let {
		items = [],
		title = safetyCopy.verdict.ruleTitle,
		loading = false,
		error,
		emptyText = safetyCopy.verdict.ruleEmpty,
		class: className = ''
	}: Props = $props();

	const severityStyles: Record<
		NonNullable<RuleCheckItem['severity']>,
		{ bg: string; fg: string; icon: 'x' | 'alert-dot' | 'info' | 'check' }
	> = {
		critical: { bg: 'bg-red-50', fg: 'text-red-ink', icon: 'x' },
		warning: { bg: 'bg-yellow-50', fg: 'text-yellow-ink', icon: 'alert-dot' },
		info: { bg: 'bg-blue-50', fg: 'text-blue-600', icon: 'info' },
		pass: { bg: 'bg-mint-100', fg: 'text-green-700', icon: 'check' }
	};
</script>

<section class={cn('flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4', className)} aria-label={title}>
	<h3 class="m-0 text-17 font-semibold text-ink">{title}</h3>

	{#if loading}
		<div class="flex flex-col gap-2" role="status">
			<Skeleton class="h-5 w-3/4" />
			<Skeleton class="h-4 w-full" />
			<Skeleton class="h-4 w-2/3" />
			<p class="m-0 type-caption text-ink-2">{safetyCopy.verdict.ruleLoading}</p>
		</div>
	{:else if error}
		<InlineBanner tone="danger" description={error} />
	{:else if items.length === 0}
		<p class="m-0 type-body text-ink-2">{emptyText}</p>
	{:else}
		<ul class="m-0 flex list-none flex-col gap-3 p-0">
			{#each items as item, index (item.id ?? `${item.code}-${index}`)}
				{@const style = severityStyles[item.severity ?? 'info']}
				<li class="flex items-start gap-2.5">
					<span
						class={cn(
							'mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-pill',
							style.bg,
							style.fg
						)}
					>
						<Icon name={style.icon} size={14} strokeWidth={2.5} />
					</span>
					<div class="flex min-w-0 flex-1 flex-col gap-1">
						<div class="flex flex-wrap items-center gap-1.5">
							<span class="rounded-md bg-surface-fill px-1.5 py-0.5 text-12 font-medium text-ink-2">
								{item.code}
							</span>
							<span class="text-15 font-medium text-ink">{item.label}</span>
						</div>
						{#if item.detail}
							<p class="m-0 type-caption text-ink-2">{item.detail}</p>
						{/if}
						{#if item.remediation}
							<p class="m-0 type-caption text-green-700">
								{safetyCopy.verdict.ruleRemediation} {item.remediation}
							</p>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</section>
