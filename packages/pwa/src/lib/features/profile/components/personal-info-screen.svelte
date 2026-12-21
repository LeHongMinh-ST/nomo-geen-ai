<script lang="ts">
	import { onMount } from 'svelte';
	import { Button, Card, Icon, PageHeader } from '#lib/components';
	import { authState, refreshHousehold } from '#lib/features/auth';
	import { resolveLocationLabel } from '#lib/features/home';
	import { householdGoalLabel, sensitiveGroupLabel } from '#lib/kernel/household-profile';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { personalInfoCopy, profileRoutes } from '../constants';

	const session = $derived(authState.session);
	const userName = $derived(session?.household.displayName ?? '');
	const avatarInitial = $derived(userName.trim().charAt(0).toUpperCase() || '');
	const locationLabel = $derived(
		session
			? resolveLocationLabel(session.household.provinceCode, session.household.communeCode)
			: personalInfoCopy.emptyValue,
	);
	const goalsLabel = $derived(
		(session?.household.goals ?? []).map(householdGoalLabel).join(', ') || personalInfoCopy.emptyValue,
	);
	const sensitiveLabel = $derived(
		(session?.household.sensitiveGroups ?? []).map(sensitiveGroupLabel).join(', ') ||
			personalInfoCopy.emptyValue,
	);
	const rows = $derived([
		{
			id: 'name',
			label: personalInfoCopy.fields.name,
			value: userName || personalInfoCopy.emptyValue,
		},
		{
			id: 'account',
			label: personalInfoCopy.fields.account,
			value: session?.account.loginIdentifier ?? personalInfoCopy.emptyValue,
		},
		{
			id: 'location',
			label: personalInfoCopy.fields.location,
			value: locationLabel,
		},
		{
			id: 'goals',
			label: personalInfoCopy.fields.goals,
			value: goalsLabel,
		},
		{
			id: 'sensitiveGroups',
			label: personalInfoCopy.fields.sensitiveGroups,
			value: sensitiveLabel,
		},
	]);

	onMount(() => {
		void refreshHousehold().catch(() => {
			// Offline/cached session remains visible; edits require network.
		});
	});

	function editByVoice(): void {
		void goto(`${resolve(profileRoutes.voice)}?q=${encodeURIComponent(personalInfoCopy.editPrompt)}`);
	}
</script>

<svelte:head>
	<title>{personalInfoCopy.metaTitle}</title>
	<meta name="description" content={personalInfoCopy.metaDescription} />
</svelte:head>

<div class="app-frame flex min-h-dvh flex-col bg-surface-board">
	<PageHeader title={personalInfoCopy.headerTitle} backHref={profileRoutes.profile} />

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
			{personalInfoCopy.editCta}
		</Button>
		<p class="m-0 mt-2.5 text-center text-13 leading-[18px] text-ink-2">
			{personalInfoCopy.editHint}
		</p>
	</main>
</div>
