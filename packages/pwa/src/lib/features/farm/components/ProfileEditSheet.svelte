<script lang="ts">
	import BottomSheet from '#lib/components/BottomSheet.svelte';
	import Button from '#lib/components/Button.svelte';
	import DateTimePicker from '#lib/components/DateTimePicker.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import TextAreaField from '#lib/components/TextAreaField.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import type { FarmProfileFarm, PatchFarmProfileRequest } from '#lib/kernel/api';
	import { productionProfileCopy } from '../constants';
	import {
		buildProfilePatch,
		type FormErrors,
		type ProfileFormValues,
		profileToForm,
	} from '../profile-model';

	interface Props {
		open?: boolean;
		farm: FarmProfileFarm;
		saving?: boolean;
		staleMessage?: string | null;
		errorMessage?: string | null;
		onsubmit?: (patch: PatchFarmProfileRequest) => void | Promise<void>;
		onreload?: () => void | Promise<void>;
		onVoiceEdit?: () => void;
	}

	let {
		open = $bindable(false),
		farm,
		saving = false,
		staleMessage,
		errorMessage,
		onsubmit,
		onreload,
		onVoiceEdit,
	}: Props = $props();

	const copy = productionProfileCopy.forms;
	let values = $state<ProfileFormValues>({
		displayName: '',
		areaM2: '',
		purpose: '',
		soilType: '',
		soilNotes: '',
		baselineInputNote: '',
		expectedStartAt: '',
		waterSource: '',
	});
	let errors = $state<FormErrors<ProfileFormValues>>({});

	$effect(() => {
		if (!open) return;
		values = profileToForm(farm);
		errors = {};
	});

	function submit(): void {
		const result = buildProfilePatch(farm, values);
		errors = result.errors;
		if (!result.payload) {
			if (Object.keys(result.errors).length === 0) open = false;
			return;
		}
		void onsubmit?.(result.payload);
	}
</script>

<BottomSheet bind:open title={copy.profileTitle} description={copy.profileDescription}>
	<div class="flex max-h-[70dvh] flex-col gap-3 overflow-y-auto px-0.5 pb-3">
		{#if staleMessage}
			<InlineBanner
				tone="warn"
				title={copy.staleTitle}
				description={staleMessage}
				actionLabel={copy.staleAction}
				onAction={() => void onreload?.()}
			/>
		{:else if errorMessage}
			<InlineBanner tone="danger" title={copy.saveErrorTitle} description={errorMessage} />
		{/if}

		{#if onVoiceEdit}
			<Button variant="tonal-green" size="m" full disabled={saving} onclick={onVoiceEdit}>
				<Icon name="mic" size={18} strokeWidth={1.8} />
				{copy.voiceEdit}
			</Button>
		{/if}

		<TextField
			label={copy.fields.displayName}
			bind:value={values.displayName}
			error={errors.displayName}
			maxlength={160}
			required
		/>
		<TextField
			label={copy.fields.areaM2}
			bind:value={values.areaM2}
			error={errors.areaM2}
			inputmode="decimal"
		/>
		<TextField
			label={copy.fields.purpose}
			bind:value={values.purpose}
			error={errors.purpose}
			maxlength={160}
		/>
		<TextField
			label={copy.fields.soilType}
			bind:value={values.soilType}
			error={errors.soilType}
			maxlength={80}
		/>
		<TextField
			label={copy.fields.waterSource}
			bind:value={values.waterSource}
			error={errors.waterSource}
			maxlength={80}
		/>
		<DateTimePicker
			label={copy.fields.expectedStartAt}
			bind:value={values.expectedStartAt}
			mode="date"
			error={errors.expectedStartAt}
			placeholder="Chọn ngày"
		/>
		<TextAreaField
			label={copy.fields.soilNotes}
			bind:value={values.soilNotes}
			error={errors.soilNotes}
			maxlength={2000}
		/>
		<TextAreaField
			label={copy.fields.baselineInputNote}
			bind:value={values.baselineInputNote}
			error={errors.baselineInputNote}
			maxlength={2000}
		/>

		<div class="flex gap-2 pb-2">
			<Button variant="tonal-green" size="l" full onclick={() => (open = false)}>
				{copy.cancel}
			</Button>
			<Button variant="primary" size="l" full loading={saving} onclick={submit}>
				{saving ? copy.saving : copy.save}
			</Button>
		</div>
	</div>
</BottomSheet>
