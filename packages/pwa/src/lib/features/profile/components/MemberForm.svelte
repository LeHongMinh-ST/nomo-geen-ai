<script lang="ts">
	import {
		BottomSheet,
		Button,
		Checkbox,
		InlineBanner,
		Radio,
		SelectCombobox,
		type SelectOption, 
		TextField
	} from '#lib/components';
	import { SENSITIVE_GROUP_OPTIONS } from '#lib/kernel/household-profile';
	import { profileComponentsCopy } from '../constants';
	import type { HouseholdMember, HouseholdRole, MemberFormValue } from '../types';

	interface Props {
		open?: boolean;
		member?: HouseholdMember | null;
		loading?: boolean;
		error?: string;
		disabled?: boolean;
		class?: string;
		onsubmit?: (value: MemberFormValue) => void;
		oncancel?: () => void;
		onDelete?: (member: HouseholdMember) => void;
	}

	const copy = profileComponentsCopy.memberForm;
	const relationOptions: SelectOption[] = copy.relations.map((item) => ({
		value: item.value,
		label: item.label
	}));

	let {
		open = $bindable(false),
		member = null,
		loading = false,
		error,
		disabled = false,
		class: className = '',
		onsubmit,
		oncancel,
		onDelete
	}: Props = $props();

	let name = $state('');
	let relation = $state('');
	let role = $state<HouseholdRole>('member');
	let birthYear = $state('');
	let sensitiveGroups = $state<string[]>([]);
	let nameError = $state('');
	let relationError = $state('');
	let birthYearError = $state('');

	$effect(() => {
		if (!open) return;
		name = member?.name ?? '';
		relation = member?.relation ?? '';
		role = member?.role ?? 'member';
		birthYear = member?.birthYear ?? '';
		sensitiveGroups = [...(member?.sensitiveGroups ?? [])];
		nameError = '';
		relationError = '';
		birthYearError = '';
	});

	const isEditing = $derived(Boolean(member));
	const title = $derived(isEditing ? copy.titleEdit : copy.titleCreate);
	const canDelete = $derived(isEditing && member?.role !== 'owner' && Boolean(onDelete));

	function toggleSensitive(value: string, checked: boolean) {
		sensitiveGroups = checked
			? [...new Set([...sensitiveGroups, value])]
			: sensitiveGroups.filter((item) => item !== value);
	}

	function submit() {
		if (disabled || loading) return;
		nameError = name.trim() ? '' : copy.nameRequired;
		relationError = relation ? '' : copy.relationRequired;
		birthYearError =
			birthYear.trim() && !/^\d{4}$/.test(birthYear.trim()) ? copy.birthYearInvalid : '';
		if (nameError || relationError || birthYearError) return;
		onsubmit?.({
			name: name.trim(),
			relation,
			role,
			birthYear: birthYear.trim(),
			sensitiveGroups: [...sensitiveGroups]
		});
	}

	function cancel() {
		open = false;
		oncancel?.();
	}
</script>

<BottomSheet bind:open {title} description={copy.description} class={className}>
	{#if error}
		<InlineBanner tone="danger" description={error} />
	{/if}

	<div class="flex flex-col gap-3">
		<TextField
			bind:value={name}
			label={copy.nameLabel}
			placeholder={copy.namePlaceholder}
			required
			error={nameError}
			disabled={disabled || loading}
			oninput={() => (nameError = '')}
		/>
		<SelectCombobox
			label={copy.relationLabel}
			options={relationOptions}
			value={relation}
			placeholder={copy.relationPlaceholder}
			error={relationError}
			disabled={disabled || loading}
			onchange={(next) => {
				relation = next;
				relationError = '';
			}}
		/>
		<fieldset class="m-0 flex flex-col gap-1 border-0 p-0" aria-label={copy.roleLabel}>
			<legend class="p-0 text-15 font-medium text-ink">{copy.roleLabel}</legend>
			{#each copy.roles as option (option.value)}
				<Radio
					name="member-role"
					value={option.value}
					label={option.label}
					description={option.description}
					checked={role === option.value}
					disabled={disabled || loading}
					onchange={() => (role = option.value as HouseholdRole)}
				/>
			{/each}
		</fieldset>
		<TextField
			bind:value={birthYear}
			label={copy.birthYearLabel}
			placeholder={copy.birthYearPlaceholder}
			inputmode="numeric"
			maxlength={4}
			error={birthYearError}
			disabled={disabled || loading}
			oninput={() => (birthYearError = '')}
		/>
		<fieldset class="m-0 flex flex-col gap-1 border-0 p-0" aria-label={copy.sensitiveLabel}>
			<legend class="p-0 text-15 font-medium text-ink">{copy.sensitiveLabel}</legend>
			{#each SENSITIVE_GROUP_OPTIONS as option (option.value)}
				<Checkbox
					checked={sensitiveGroups.includes(option.value)}
					label={option.label}
					disabled={disabled || loading}
					onchange={(checked) => toggleSensitive(option.value, checked)}
				/>
			{/each}
		</fieldset>
	</div>

	<div class="mt-2 flex flex-col gap-2">
		<Button variant="primary" size="l" full loading={loading} disabled={disabled} onclick={submit}>
			{loading ? copy.saving : copy.save}
		</Button>
		<Button variant="tonal-green" size="m" full disabled={loading} onclick={cancel}>
			{copy.cancel}
		</Button>
		{#if canDelete && member}
			<Button
				variant="danger"
				size="m"
				full
				disabled={disabled || loading}
				onclick={() => onDelete?.(member)}
			>
				{copy.delete}
			</Button>
		{/if}
	</div>
</BottomSheet>
