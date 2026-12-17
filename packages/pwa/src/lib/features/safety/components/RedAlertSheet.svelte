<script lang="ts">
	import BottomSheet from '#lib/components/BottomSheet.svelte';
	import Button from '#lib/components/Button.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import { safetyCopy } from '../constants';
	import type { ExtensionContact } from '../types';
	import ExtensionContactCard from './ExtensionContactCard.svelte';

	interface Props {
		open?: boolean;
		herdName?: string;
		reason?: string;
		signs?: string[];
		contact?: ExtensionContact | null;
		contactLoading?: boolean;
		onCall?: (phone: string) => void;
		onLogEvent?: () => void;
		onClose?: () => void;
		disabled?: boolean;
		class?: string;
	}

	let {
		open = $bindable(false),
		herdName,
		reason,
		signs = [],
		contact,
		contactLoading = false,
		onCall,
		onLogEvent,
		onClose,
		disabled = false,
		class: className = ''
	}: Props = $props();

	function close() {
		open = false;
		onClose?.();
	}
</script>

<BottomSheet
	bind:open
	title={safetyCopy.redAlert.sheetTitle}
	description={safetyCopy.redAlert.sheetSubtitle}
	class={className}
>
	<div class="flex max-h-[65vh] flex-col gap-4 overflow-y-auto pr-1">
		{#if herdName || reason || signs.length > 0}
			<section class="flex flex-col gap-1.5 rounded-block border border-red-border bg-red-wash p-3">
				{#if herdName}
					<p class="m-0 type-caption text-ink-2">
						{safetyCopy.redAlert.herdLabel}: <span class="font-medium text-ink">{herdName}</span>
					</p>
				{/if}
				{#if reason}
					<p class="m-0 text-15 font-medium text-red-ink">{reason}</p>
				{/if}
				{#if signs.length > 0}
					<div class="flex flex-col gap-1">
						<span class="type-caption font-medium text-ink-2">{safetyCopy.redAlert.reasonLabel}</span>
						<ul class="m-0 flex list-disc flex-col gap-0.5 pl-4 type-body text-ink">
							{#each signs as sign (sign)}
								<li>{sign}</li>
							{/each}
						</ul>
					</div>
				{/if}
			</section>
		{/if}

		<section class="flex flex-col gap-2">
			<h3 class="m-0 text-16 font-semibold text-ink">{safetyCopy.redAlert.stepsTitle}</h3>
			<ol class="m-0 flex list-none flex-col gap-2 p-0">
				{#each safetyCopy.redAlert.steps as step, index (step)}
					<li class="flex items-start gap-2.5 rounded-block border border-card-border-soft bg-white p-3">
						<span class="flex size-7 shrink-0 items-center justify-center rounded-pill bg-red-50 text-13 font-semibold text-red-ink">
							{index + 1}
						</span>
						<span class="type-body text-ink">{step}</span>
					</li>
				{/each}
			</ol>
		</section>

		<InlineBanner tone="warn" description={safetyCopy.redAlert.familyWarning} />

		<ExtensionContactCard
			contact={contact}
			label={safetyCopy.redAlert.contactTitle}
			loading={contactLoading}
			{onCall}
			{disabled}
		/>

		<div class="flex flex-col gap-2 pb-1">
			{#if onLogEvent}
				<Button variant="primary" size="l" full disabled={disabled} onclick={onLogEvent}>
					{safetyCopy.redAlert.logEvent}
				</Button>
			{/if}
			<Button variant="tonal-green" size="m" full disabled={disabled} onclick={close}>
				{safetyCopy.redAlert.understood}
			</Button>
		</div>
	</div>
</BottomSheet>
