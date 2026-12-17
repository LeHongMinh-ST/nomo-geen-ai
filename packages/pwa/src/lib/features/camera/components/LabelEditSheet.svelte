<script lang="ts">
	import { untrack } from 'svelte';
	import BottomSheet from '#lib/components/BottomSheet.svelte';
	import Button from '#lib/components/Button.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import TextAreaField from '#lib/components/TextAreaField.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import { cameraCopy } from '../constants';
	import type { LabelProductData } from '../types';

	interface Props {
		open?: boolean;
		value: LabelProductData;
		saving?: boolean;
		disabled?: boolean;
		error?: string;
		onSave?: (next: LabelProductData) => void;
		oncancel?: () => void;
	}

	let {
		open = $bindable(false),
		value,
		saving = false,
		disabled = false,
		error,
		onSave,
		oncancel
	}: Props = $props();

	function normalize(next: LabelProductData): LabelProductData {
		return {
			...next,
			productName: next.productName ?? '',
			productType: next.productType ?? '',
			activeIngredient: next.activeIngredient ?? '',
			concentration: next.concentration ?? '',
			toxicityClass: next.toxicityClass ?? '',
			targets: next.targets ?? '',
			dosage: next.dosage ?? '',
			withdrawalPeriod: next.withdrawalPeriod ?? '',
			animalWithdrawal: next.animalWithdrawal ?? '',
			beeFishToxicity: next.beeFishToxicity ?? '',
			protection: next.protection ?? '',
			expiryDate: next.expiryDate ?? '',
			compatibleCrops: next.compatibleCrops ?? '',
			incompatibleCrops: next.incompatibleCrops ?? '',
			plainExplanation: next.plainExplanation ?? ''
		};
	}

	let draft = $state<LabelProductData>(untrack(() => normalize(value)));

	$effect(() => {
		if (open) {
			untrack(() => {
				draft = normalize(value);
			});
		}
	});

	const busy = $derived(disabled || saving);
	const nameMissing = $derived(draft.productName.trim().length === 0);
	const saveDisabled = $derived(busy || nameMissing);

	function close() {
		if (saving) return;
		open = false;
		oncancel?.();
	}

	function save() {
		if (saveDisabled) return;
		onSave?.({
			...value,
			...draft,
			productName: draft.productName.trim()
		});
	}
</script>

<BottomSheet
	bind:open
	title={cameraCopy.label.editSheet.title}
	description={cameraCopy.label.editSheet.description}
>
	<div class="mt-2 flex max-h-[68vh] flex-col gap-3 overflow-y-auto pr-0.5">
		{#if error}
			<InlineBanner
				tone="danger"
				title={cameraCopy.label.editSheet.errorTitle}
				description={error}
			/>
		{/if}

		<TextField
			label={cameraCopy.label.facts.productName}
			bind:value={draft.productName}
			required
			disabled={busy}
			error={nameMissing ? cameraCopy.label.editSheet.nameRequired : undefined}
			placeholder={cameraCopy.label.editSheet.namePlaceholder}
		/>
		<TextField
			label={cameraCopy.label.facts.productType}
			bind:value={draft.productType}
			disabled={busy}
		/>
		<TextField
			label={cameraCopy.label.facts.activeIngredient}
			bind:value={draft.activeIngredient}
			disabled={busy}
		/>
		<TextField
			label={cameraCopy.label.facts.concentration}
			bind:value={draft.concentration}
			disabled={busy}
		/>
		<TextField
			label={cameraCopy.label.facts.toxicityClass}
			bind:value={draft.toxicityClass}
			disabled={busy}
		/>
		<TextField
			label={cameraCopy.label.facts.targets}
			bind:value={draft.targets}
			disabled={busy}
		/>
		<TextField
			label={cameraCopy.label.facts.dosage}
			bind:value={draft.dosage}
			disabled={busy}
		/>
		<TextField
			label={cameraCopy.label.facts.withdrawalPeriod}
			bind:value={draft.withdrawalPeriod}
			disabled={busy}
		/>
		<TextField
			label={cameraCopy.label.facts.animalWithdrawal}
			bind:value={draft.animalWithdrawal}
			disabled={busy}
		/>
		<TextField
			label={cameraCopy.label.facts.beeFishToxicity}
			bind:value={draft.beeFishToxicity}
			disabled={busy}
		/>
		<TextField
			label={cameraCopy.label.facts.protection}
			bind:value={draft.protection}
			disabled={busy}
		/>
		<TextField
			label={cameraCopy.label.facts.expiryDate}
			bind:value={draft.expiryDate}
			disabled={busy}
		/>
		<span class="mt-1 text-15 font-semibold text-ink">{cameraCopy.label.editSheet.moreFields}</span>
		<TextField
			label={cameraCopy.label.facts.compatibleCrops}
			bind:value={draft.compatibleCrops}
			disabled={busy}
		/>
		<TextField
			label={cameraCopy.label.facts.incompatibleCrops}
			bind:value={draft.incompatibleCrops}
			disabled={busy}
		/>
		<TextAreaField
			label={cameraCopy.label.explanationTitle}
			bind:value={draft.plainExplanation}
			disabled={busy}
		/>

		<Button
			variant="primary"
			size="l"
			full
			loading={saving}
			disabled={saveDisabled}
			onclick={save}
		>
			{saving ? cameraCopy.label.editSheet.saving : cameraCopy.label.editSheet.save}
		</Button>
		<Button variant="tonal-green" size="m" full disabled={saving} onclick={close}>
			{cameraCopy.label.editSheet.cancel}
		</Button>
	</div>
</BottomSheet>
