<script lang="ts">
	import BottomSheet from '#lib/components/BottomSheet.svelte';
	import Button from '#lib/components/Button.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import SelectCombobox from '#lib/components/SelectCombobox.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import type { FarmProfileSite, PatchFarmSiteRequest } from '#lib/kernel/api';
	import { productionProfileCopy } from '../constants';
	import {
		buildSitePatch,
		type FormErrors,
		profileFormOptions,
		type SiteFormValues,
		siteToForm,
	} from '../profile-model';

	interface Props {
		open?: boolean;
		site: FarmProfileSite;
		saving?: boolean;
		errorMessage?: string | null;
		onsubmit?: (patch: PatchFarmSiteRequest) => void | Promise<void>;
	}

	let {
		open = $bindable(false),
		site,
		saving = false,
		errorMessage,
		onsubmit,
	}: Props = $props();

	const copy = productionProfileCopy.forms;
	let values = $state<SiteFormValues>({ name: '', type: 'LUONG', areaM2: '', status: 'ACTIVE' });
	let errors = $state<FormErrors<SiteFormValues>>({});

	$effect(() => {
		if (!open) return;
		values = siteToForm(site);
		errors = {};
	});

	function submit(): void {
		const result = buildSitePatch(site, values);
		errors = result.errors;
		if (!result.payload) {
			if (Object.keys(result.errors).length === 0) open = false;
			return;
		}
		void onsubmit?.(result.payload);
	}
</script>

<BottomSheet bind:open title={copy.siteTitle} description={copy.siteDescription}>
	<div class="flex max-h-[70dvh] flex-col gap-3 overflow-y-auto px-0.5 pb-3">
		{#if errorMessage}
			<InlineBanner tone="danger" title={copy.saveErrorTitle} description={errorMessage} />
		{/if}
		<TextField
			label={copy.fields.siteName}
			bind:value={values.name}
			error={errors.name}
			maxlength={160}
			required
		/>
		<SelectCombobox
			label={copy.fields.siteType}
			options={profileFormOptions.siteType}
			bind:value={values.type}
			error={errors.type}
			searchable={false}
		/>
		<TextField
			label={copy.fields.siteAreaM2}
			bind:value={values.areaM2}
			error={errors.areaM2}
			inputmode="decimal"
		/>
		<SelectCombobox
			label={copy.fields.siteStatus}
			options={profileFormOptions.siteStatus}
			bind:value={values.status}
			error={errors.status}
			searchable={false}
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
