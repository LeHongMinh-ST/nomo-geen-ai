<script lang="ts">
	import BottomSheet from '#lib/components/BottomSheet.svelte';
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { farmCopy } from '../constants';
	import type { QuickLogOption } from '../types';

	interface Props {
		open?: boolean;
		options?: QuickLogOption[];
		title?: string;
		description?: string;
		loading?: boolean;
		error?: string;
		onRetry?: () => void;
		offline?: boolean;
		onselect?: (option: QuickLogOption) => void;
		onCheckWithAi?: (option: QuickLogOption) => void;
		onVoice?: () => void;
		onManual?: () => void;
		onCancel?: () => void;
		disabled?: boolean;
		class?: string;
	}

	let {
		open = $bindable(false),
		options,
		title = farmCopy.journal.quickTitle,
		description = farmCopy.journal.quickDescription,
		loading = false,
		error,
		onRetry,
		offline = false,
		onselect,
		onCheckWithAi,
		onVoice,
		onManual,
		onCancel,
		disabled = false,
		class: className = ''
	}: Props = $props();

	const copy = farmCopy.journal;
	const defaultOptions: QuickLogOption[] = copy.quickOptions.map((item) => ({ ...item }));
	const listedOptions = $derived(options ?? defaultOptions);

	function choose(option: QuickLogOption) {
		if (disabled) return;
		if (option.requiresAiCheck) {
			if (!onCheckWithAi) return;
			onCheckWithAi(option);
			open = false;
			return;
		}
		if (!onselect) return;
		onselect(option);
		open = false;
	}

	function close() {
		if (disabled) return;
		open = false;
		onCancel?.();
	}
</script>

<BottomSheet bind:open {title} {description} class={className}>
	<div class="mt-2 flex max-h-[68vh] flex-col gap-3 overflow-y-auto pr-0.5">
		{#if offline}
			<InlineBanner tone="warn" description={copy.quickOffline} />
		{/if}

		{#if onVoice || onManual}
			<div class="flex flex-wrap gap-2">
				{#if onVoice}
					<Button variant="tonal-green" size="m" disabled={disabled} onclick={onVoice}>
						<Icon name="mic" size={18} strokeWidth={1.75} />
						{copy.quickVoice}
					</Button>
				{/if}
				{#if onManual}
					<Button variant="tonal-blue" size="m" disabled={disabled} onclick={onManual}>
						<Icon name="ban-phim" size={18} strokeWidth={1.75} />
						{copy.quickManual}
					</Button>
				{/if}
			</div>
		{/if}

		{#if loading}
			<div class="flex flex-col gap-2" role="status">
				<Skeleton class="h-14 w-full rounded-block" />
				<Skeleton class="h-14 w-full rounded-block" />
				<p class="m-0 type-caption text-ink-2">{copy.quickLoading}</p>
			</div>
		{:else if error}
			<InlineBanner
				tone="danger"
				title={copy.quickErrorTitle}
				description={error || copy.quickErrorDetail}
				actionLabel={onRetry ? farmCopy.common.retry : undefined}
				onAction={onRetry}
			/>
		{:else if listedOptions.length === 0}
			<p class="m-0 rounded-block border border-card-border-soft bg-surface-tint p-3 type-body text-ink-2">
				{copy.quickEmpty}
			</p>
		{:else}
			<div class="flex flex-col overflow-hidden rounded-block border border-line-soft">
				{#each listedOptions as option, index (option.value)}
					<button
						type="button"
						disabled={disabled ||
							(option.requiresAiCheck ? !onCheckWithAi : !onselect)}
						class="flex min-h-14 items-center gap-3 bg-white px-3 py-2 text-left text-ink transition-colors active:bg-surface-fill disabled:cursor-not-allowed disabled:opacity-60"
						class:border-t={index > 0}
						class:border-line-soft={index > 0}
						onclick={() => choose(option)}
					>
						<span
							class="flex size-10 shrink-0 items-center justify-center rounded-icon-tile-sm border border-divider bg-mint-50 text-green-700"
						>
							<Icon name={option.icon} size={20} strokeWidth={1.75} />
						</span>
						<span class="flex min-w-0 flex-1 flex-col">
							<span class="text-15 font-medium text-ink">{option.label}</span>
							{#if option.description}
								<span class="type-caption text-ink-2">{option.description}</span>
							{/if}
						</span>
						{#if option.requiresAiCheck}
							<span
								class="inline-flex shrink-0 items-center gap-1 rounded-pill border border-mint-200 bg-mint-50 px-2 py-1 text-12 font-medium text-green-700"
							>
								<Icon name="sparkle" size={13} strokeWidth={1.75} />
								{copy.quickCheckWithAi}
							</span>
						{:else}
							<Icon name="chevron-right" size={18} strokeWidth={1.75} class="shrink-0 text-ink-2" />
						{/if}
					</button>
				{/each}
			</div>
		{/if}

		<Button variant="tonal-green" size="m" full disabled={disabled} onclick={close}>
			{farmCopy.common.cancel}
		</Button>
	</div>
</BottomSheet>
