<script lang="ts">
	import { Button, Card, ConfirmDialog, Icon, InlineBanner } from '#lib/components';
	import { cn } from '#lib/utils/cn';
	import { profileComponentsCopy } from '../constants';

	interface Props {
		exporting?: boolean;
		deleting?: boolean;
		disabled?: boolean;
		message?: string;
		error?: string;
		confirmDelete?: boolean;
		class?: string;
		onExport?: () => void;
		onDeleteRequest?: () => void;
	}

	let {
		exporting = false,
		deleting = false,
		disabled = false,
		message,
		error,
		confirmDelete = true,
		class: className = '',
		onExport,
		onDeleteRequest
	}: Props = $props();

	const copy = profileComponentsCopy.privacy;
	let confirmOpen = $state(false);
	const busy = $derived(exporting || deleting);

	function requestDelete() {
		if (disabled || busy || !onDeleteRequest) return;
		if (confirmDelete) {
			confirmOpen = true;
			return;
		}
		onDeleteRequest();
	}

	function confirmDeleteAction() {
		confirmOpen = false;
		onDeleteRequest?.();
	}
</script>

<section class={cn('flex flex-col gap-3', className)} aria-label={copy.title}>
	<div class="flex flex-col gap-0.5">
		<h2 class="type-section m-0 text-ink">{copy.title}</h2>
		<p class="m-0 type-caption text-ink-2">{copy.subtitle}</p>
	</div>

	{#if error}
		<InlineBanner tone="danger" description={error} />
	{/if}
	{#if message}
		<InlineBanner tone="safe" description={message} />
	{/if}

	<Card class="flex flex-col gap-2 rounded-[16px] border-0 bg-mint-50 p-3">
		{#each copy.points as point (point)}
			<p class="m-0 flex items-start gap-2 type-caption text-ink-2">
				<Icon name="check" size={16} strokeWidth={2} class="mt-0.5 shrink-0 text-green-700" />
				{point}
			</p>
		{/each}
	</Card>

	<Card
		class="flex flex-col gap-3 rounded-[22px] border-0 p-4"
		style="box-shadow: 0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07)"
	>
		<div class="flex flex-col gap-0.5">
			<h3 class="type-card-title m-0 text-ink">{copy.exportTitle}</h3>
			<p class="m-0 type-caption text-ink-2">{copy.exportDescription}</p>
		</div>
		<Button
			variant="tonal-blue"
			size="m"
			full
			loading={exporting}
			disabled={disabled || busy || !onExport}
			onclick={() => !disabled && !busy && onExport?.()}
		>
			<Icon name="download" size={18} strokeWidth={1.75} />
			{exporting ? copy.exporting : copy.exportLabel}
		</Button>
	</Card>

	<Card
		class="flex flex-col gap-3 rounded-[22px] border-0 p-4"
		style="box-shadow: 0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07)"
	>
		<div class="flex flex-col gap-0.5">
			<h3 class="type-card-title m-0 text-red-ink">{copy.deleteTitle}</h3>
			<p class="m-0 type-caption text-ink-2">{copy.deleteDescription}</p>
		</div>
		<Button
			variant="danger"
			size="m"
			full
			loading={deleting}
			disabled={disabled || busy || !onDeleteRequest}
			onclick={requestDelete}
		>
			<Icon name="trash" size={18} strokeWidth={1.75} />
			{deleting ? copy.deleting : copy.deleteLabel}
		</Button>
	</Card>

	<ConfirmDialog
		bind:open={confirmOpen}
		title={copy.deleteConfirmTitle}
		description={copy.deleteConfirmDescription}
		confirmLabel={copy.deleteConfirmLabel}
		cancelLabel={copy.cancelLabel}
		icon="trash"
		onConfirm={confirmDeleteAction}
	/>
</section>
