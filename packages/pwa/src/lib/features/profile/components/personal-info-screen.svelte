<script lang="ts">
	import { onMount, tick } from 'svelte';
	import {
		Button,
		Card,
		Checkbox,
		Icon,
		InlineBanner,
		PageHeader,
		SelectCombobox,
		type SelectOption,
		TextField,
		Toast,
	} from '#lib/components';
	import { authState, refreshHousehold } from '#lib/features/auth';
	import { locationCatalog, resolveLocationLabel } from '#lib/features/home';
	import { api, apiErrorMessage, toApiError, type UpdateHouseholdRequest } from '#lib/kernel/api';
	import {
		HOUSEHOLD_GOAL_OPTIONS,
		type HouseholdGoal,
		householdGoalLabel,
		parseHouseholdGoalList,
		parseSensitiveGroupList,
		SENSITIVE_GROUP_OPTIONS,
		type SensitiveGroup,
		sensitiveGroupLabel,
	} from '#lib/kernel/household-profile';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { personalInfoCopy, profileRoutes } from '../constants';

	type FieldErrors = {
		displayName?: string;
		provinceCode?: string;
		communeCode?: string;
		goals?: string;
		sensitiveGroups?: string;
	};

	// Same location code rule as server access-household validateLocation.
	const LOCATION_CODE_RULE = /^[A-Za-z0-9_-]{2,10}$/;
	const copy = personalInfoCopy;

	const session = $derived(authState.session);
	const userName = $derived(session?.household.displayName ?? '');
	const avatarInitial = $derived(userName.trim().charAt(0).toUpperCase() || '');
	const locationLabel = $derived(
		session
			? resolveLocationLabel(session.household.provinceCode, session.household.communeCode)
			: copy.emptyValue,
	);
	const goalsLabel = $derived(
		(session?.household.goals ?? []).map(householdGoalLabel).join(', ') || copy.emptyValue,
	);
	const sensitiveLabel = $derived(
		(session?.household.sensitiveGroups ?? []).map(sensitiveGroupLabel).join(', ') ||
			copy.emptyValue,
	);
	const rows = $derived([
		{
			id: 'name',
			label: copy.fields.name,
			value: userName || copy.emptyValue,
		},
		{
			id: 'account',
			label: copy.fields.account,
			value: session?.account.loginIdentifier ?? copy.emptyValue,
		},
		{
			id: 'location',
			label: copy.fields.location,
			value: locationLabel,
		},
		{
			id: 'goals',
			label: copy.fields.goals,
			value: goalsLabel,
		},
		{
			id: 'sensitiveGroups',
			label: copy.fields.sensitiveGroups,
			value: sensitiveLabel,
		},
	]);

	let formOpen = $state(false);
	let displayName = $state('');
	let provinceCode = $state('');
	let communeCode = $state('');
	let goals = $state<HouseholdGoal[]>([]);
	let sensitiveGroups = $state<SensitiveGroup[]>([]);
	let fieldErrors = $state<FieldErrors>({});
	let saveError = $state('');
	let saving = $state(false);
	let toastOpen = $state(false);

	const provinceOptions = $derived.by(() => {
		const options: SelectOption[] = Object.entries(locationCatalog.provinces).map(
			([value, label]) => ({ value, label }),
		);
		if (provinceCode && !options.some((option) => option.value === provinceCode)) {
			options.push({ value: provinceCode, label: provinceCode });
		}
		return options;
	});

	const communeOptions = $derived.by(() => {
		const byProvince = locationCatalog.communeByProvince as Record<string, readonly string[]>;
		const communeLabels = locationCatalog.communes as Record<string, string>;
		const options = (byProvince[provinceCode] ?? []).map((value) => ({
			value,
			label: communeLabels[value] ?? value,
		}));
		if (communeCode && !options.some((option) => option.value === communeCode)) {
			options.push({ value: communeCode, label: communeLabels[communeCode] ?? communeCode });
		}
		return options;
	});

	onMount(() => {
		void refreshHousehold().catch(() => {
			// Offline/cached session remains visible; edits require network.
		});
	});

	function editByVoice(): void {
		void goto(`${resolve(profileRoutes.ai)}?q=${encodeURIComponent(copy.editPrompt)}`);
	}

	async function openManualForm(): Promise<void> {
		const household = authState.session?.household;
		displayName = household?.displayName ?? '';
		provinceCode = household?.provinceCode ?? '';
		communeCode = household?.communeCode ?? '';
		goals = [...(household?.goals ?? [])];
		sensitiveGroups = [...(household?.sensitiveGroups ?? [])];
		fieldErrors = {};
		saveError = '';
		formOpen = true;
		await tick();
		if (typeof document !== 'undefined') {
			document.getElementById('personal-info-name')?.focus();
		}
	}

	function closeManualForm(): void {
		if (saving) return;
		formOpen = false;
		fieldErrors = {};
		saveError = '';
	}

	function clearFieldError(field: keyof FieldErrors): void {
		const next = { ...fieldErrors };
		delete next[field];
		fieldErrors = next;
		saveError = '';
	}

	function toggleGoal(value: HouseholdGoal): void {
		goals = goals.includes(value) ? goals.filter((item) => item !== value) : [...goals, value];
		clearFieldError('goals');
	}

	function toggleSensitiveGroup(value: SensitiveGroup, checked: boolean): void {
		sensitiveGroups = checked
			? [...new Set([...sensitiveGroups, value])]
			: sensitiveGroups.filter((item) => item !== value);
		clearFieldError('sensitiveGroups');
	}

	function sameList(left: readonly string[], right: readonly string[] | undefined): boolean {
		return (
			left.length === (right?.length ?? 0) && left.every((item, index) => item === right?.[index])
		);
	}

	function focusFirstError(errors: FieldErrors): void {
		if (typeof document === 'undefined') return;
		const ids: Array<[keyof FieldErrors, string]> = [
			['displayName', 'personal-info-name'],
			['provinceCode', 'personal-info-province'],
			['communeCode', 'personal-info-commune'],
			['goals', 'personal-info-goals'],
			['sensitiveGroups', 'personal-info-sensitive-groups'],
		];
		const found = ids.find(([field]) => Boolean(errors[field]));
		if (found) document.getElementById(found[1])?.focus();
	}

	function buildPatch(): UpdateHouseholdRequest | null {
		const errors: FieldErrors = {};
		const name = displayName.trim();
		if (!name) errors.displayName = copy.errors.displayNameRequired;
		else if (name.length > 160) errors.displayName = copy.errors.displayNameTooLong;

		const province = provinceCode.trim().toUpperCase();
		const commune = communeCode.trim().toUpperCase();
		if (!province) errors.provinceCode = copy.errors.provinceRequired;
		else if (!LOCATION_CODE_RULE.test(province)) errors.provinceCode = copy.errors.locationInvalid;
		if (!commune) errors.communeCode = copy.errors.communeRequired;
		else if (!LOCATION_CODE_RULE.test(commune)) errors.communeCode = copy.errors.locationInvalid;

		const goalsResult = parseHouseholdGoalList(goals);
		if (!goalsResult.ok) {
			errors.goals =
				goalsResult.error.reason === 'too_many'
					? copy.errors.goalsTooMany
					: copy.errors.goalsInvalid;
		}
		const sensitiveResult = parseSensitiveGroupList(sensitiveGroups);
		if (!sensitiveResult.ok) errors.sensitiveGroups = copy.errors.sensitiveGroupsInvalid;

		fieldErrors = errors;
		if (Object.values(errors).some(Boolean)) {
			focusFirstError(errors);
			return null;
		}

		const current = authState.session?.household;
		const nextGoals = goalsResult.ok ? goalsResult.values : [];
		const nextSensitive = sensitiveResult.ok ? sensitiveResult.values : [];
		const patch: UpdateHouseholdRequest = {};
		if (current) {
			if (name !== current.displayName) patch.displayName = name;
			if (
				province !== current.provinceCode.trim().toUpperCase() ||
				commune !== current.communeCode.trim().toUpperCase()
			) {
				patch.provinceCode = province;
				patch.communeCode = commune;
			}
			if (!sameList(nextGoals, current.goals)) patch.goals = nextGoals;
			if (!sameList(nextSensitive, current.sensitiveGroups)) {
				patch.sensitiveGroups = nextSensitive;
			}
		} else {
			patch.displayName = name;
			patch.provinceCode = province;
			patch.communeCode = commune;
			patch.goals = nextGoals;
			patch.sensitiveGroups = nextSensitive;
		}
		if (Object.keys(patch).length === 0) {
			saveError = copy.errors.noChange;
			return null;
		}
		return patch;
	}

	async function submitManual(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		if (saving) return;
		saveError = '';
		const patch = buildPatch();
		if (!patch) return;
		saving = true;
		try {
			await api.updateHousehold(patch);
			await refreshHousehold();
			fieldErrors = {};
			formOpen = false;
			toastOpen = true;
		} catch (error) {
			const failure = toApiError(error);
			saveError = copy.errors.server[failure.code] ?? apiErrorMessage(error);
		} finally {
			saving = false;
		}
	}
</script>

<svelte:head>
	<title>{copy.metaTitle}</title>
	<meta name="description" content={copy.metaDescription} />
</svelte:head>

<div class="app-frame flex min-h-dvh flex-col bg-surface-board">
	<PageHeader title={copy.headerTitle} backHref={profileRoutes.profile} />

	<main class="safe-pb-page flex flex-1 flex-col items-center px-4 pt-6">
		<span
			class="flex size-[84px] items-center justify-center rounded-pill border-4 border-white bg-mint-100 text-30 font-semibold text-green-700"
			style="box-shadow: 0 4px 14px rgba(16,38,26,0.12)"
			aria-hidden="true">{avatarInitial}</span
		>

		<Card
			class="mt-4 w-full rounded-[22px] border-0 p-0"
			style="box-shadow: 0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07)"
		>
			{#each rows as row, index (row.id)}
				<div
					class={index > 0 ? 'flex flex-col gap-0.5 border-t border-line-soft px-4 py-3' : 'flex flex-col gap-0.5 px-4 py-3'}
				>
					<span class="text-13 leading-[18px] text-ink-2">{row.label}</span>
					<span class="text-16 leading-6 font-semibold text-ink">{row.value}</span>
				</div>
			{/each}
		</Card>

		<Button variant="primary" size="l" full class="mt-5" onclick={editByVoice}>
			<Icon name="mic" size={20} strokeWidth={1.9} />
			{copy.editCta}
		</Button>
		<p class="m-0 mt-2.5 text-center text-13 leading-[18px] text-ink-2">
			{copy.editHint}
		</p>

		<Button
			variant="tonal-green"
			size="l"
			full
			class="mt-3"
			aria-expanded={formOpen}
			aria-controls="personal-info-edit-form"
			onclick={() => (formOpen ? closeManualForm() : void openManualForm())}
		>
			{formOpen ? copy.manualClose : copy.manualCta}
		</Button>

		{#if formOpen}
			<section id="personal-info-edit-form" class="mt-4 w-full" aria-label={copy.formTitle}>
				<Card class="w-full rounded-[22px] border-0 p-4">
					<form onsubmit={submitManual} novalidate class="flex flex-col gap-4">
						<div class="flex flex-col gap-1">
							<h2 class="m-0 text-17 leading-6 font-semibold text-ink">{copy.formTitle}</h2>
							<p class="m-0 text-13 leading-[18px] text-ink-2">{copy.formSubtitle}</p>
						</div>

						<TextField
							id="personal-info-name"
							label={copy.form.displayNameLabel}
							placeholder={copy.form.displayNamePlaceholder}
							bind:value={displayName}
							error={fieldErrors.displayName}
							maxlength={160}
							autocomplete="name"
							disabled={saving}
							oninput={() => clearFieldError('displayName')}
						/>

						<SelectCombobox
							id="personal-info-province"
							label={copy.form.provinceLabel}
							placeholder={copy.form.provincePlaceholder}
							options={provinceOptions}
							value={provinceCode}
							error={fieldErrors.provinceCode}
							disabled={saving}
							onchange={(value) => {
								provinceCode = value;
								communeCode = '';
								clearFieldError('provinceCode');
								clearFieldError('communeCode');
							}}
						/>

						<SelectCombobox
							id="personal-info-commune"
							label={copy.form.communeLabel}
							placeholder={copy.form.communePlaceholder}
							options={communeOptions}
							value={communeCode}
							error={fieldErrors.communeCode}
							disabled={saving || !provinceCode}
							onchange={(value) => {
								communeCode = value;
								clearFieldError('communeCode');
							}}
						/>

						<fieldset
							id="personal-info-goals"
							tabindex="-1"
							class="m-0 flex flex-col gap-2 border-0 p-0 outline-none"
							aria-describedby={fieldErrors.goals ? 'personal-info-goals-error' : undefined}
						>
							<legend class="p-0 text-15 font-medium text-ink">{copy.form.goalsTitle}</legend>
							<p class="m-0 text-13 leading-[18px] text-ink-2">{copy.form.goalsHint}</p>
							<div class="flex flex-wrap gap-2">
								{#each HOUSEHOLD_GOAL_OPTIONS as option (option.value)}
									{@const selected = goals.includes(option.value)}
									<button
										type="button"
										aria-pressed={selected}
										disabled={saving}
										class={selected
											? 'min-h-11 rounded-pill border border-green-600 bg-green-600 px-4 text-15 font-medium text-white'
											: 'min-h-11 rounded-pill border border-line bg-white px-4 text-15 font-normal text-green-700'}
										onclick={() => toggleGoal(option.value)}
									>
										{option.label}
									</button>
								{/each}
							</div>
							{#if fieldErrors.goals}
								<p
									id="personal-info-goals-error"
									class="m-0 text-13 leading-[18px] text-red-ink"
									role="alert"
								>
									{fieldErrors.goals}
								</p>
							{/if}
						</fieldset>

						<fieldset
							id="personal-info-sensitive-groups"
							tabindex="-1"
							class="m-0 flex flex-col gap-2 border-0 p-0 outline-none"
							aria-describedby={fieldErrors.sensitiveGroups
								? 'personal-info-sensitive-groups-error'
								: undefined}
						>
							<legend class="p-0 text-15 font-medium text-ink">
								{copy.form.sensitiveGroupsTitle}
							</legend>
							{#each SENSITIVE_GROUP_OPTIONS as option (option.value)}
								<Checkbox
									checked={sensitiveGroups.includes(option.value)}
									label={option.label}
									disabled={saving}
									onchange={(checked) => toggleSensitiveGroup(option.value, checked)}
								/>
							{/each}
							{#if fieldErrors.sensitiveGroups}
								<p
									id="personal-info-sensitive-groups-error"
									class="m-0 text-13 leading-[18px] text-red-ink"
									role="alert"
								>
									{fieldErrors.sensitiveGroups}
								</p>
							{/if}
						</fieldset>

						{#if saveError}
							<InlineBanner tone="danger" title={copy.saveErrorTitle} description={saveError} />
						{/if}

						<div class="flex flex-col gap-2">
							<Button
								type="submit"
								variant="primary"
								size="l"
								full
								loading={saving}
								disabled={saving}
							>
								{saving ? copy.actions.saving : copy.actions.save}
							</Button>
							<Button
								variant="tonal-blue"
								size="l"
								full
								disabled={saving}
								onclick={closeManualForm}
							>
								{copy.actions.cancel}
							</Button>
						</div>
					</form>
				</Card>
			</section>
		{/if}
	</main>

	<Toast bind:open={toastOpen} message={copy.saveSuccess} />
</div>
