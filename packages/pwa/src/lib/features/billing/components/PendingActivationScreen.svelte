<script lang="ts">
	import { onMount } from 'svelte';
	import {
		Button,
		Card,
		EmptyState,
		ErrorState,
		InlineBanner,
		PageHeader,
	} from '#lib/components';
	import { authRoutes, logout, refreshPlanAccess } from '#lib/features/auth';
	import type { ApiClient, BillingPlanOption } from '#lib/kernel/api';
	import { api, apiErrorMessage } from '#lib/kernel/api';
	import { supportHotline } from '#lib/kernel/support';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		billingCopy as copy,
		formatVnd,
		pendingCopy as pending,
	} from '../constants';

	interface Props {
		client?: ApiClient;
	}

	let { client = api }: Props = $props();

	let loading = $state(true);
	let loadError = $state('');
	let plans = $state<BillingPlanOption[]>([]);
	let checking = $state(false);
	let checkMessage = $state('');
	let checkError = $state('');
	let loggingOut = $state(false);

	function limitText(limit: number | null | undefined): string {
		return limit === null || limit === undefined ? copy.unlimited : String(limit);
	}

	async function loadPlans(): Promise<void> {
		loading = true;
		loadError = '';
		try {
			const data = await client.getBillingPlans();
			plans = data.plans;
		} catch (error) {
			loadError = apiErrorMessage(error);
		} finally {
			loading = false;
		}
	}

	async function checkActivation(): Promise<void> {
		if (checking) return;
		checking = true;
		checkMessage = '';
		checkError = '';
		try {
			const active = await refreshPlanAccess();
			if (active) {
				await goto(resolve(authRoutes.home), { replaceState: true });
				return;
			}
			checkMessage = pending.stillInactive;
		} catch (error) {
			checkError = apiErrorMessage(error);
		} finally {
			checking = false;
		}
	}

	async function handleLogout(): Promise<void> {
		if (loggingOut) return;
		loggingOut = true;
		try {
			await logout();
			await goto(resolve(authRoutes.login), { replaceState: true });
		} finally {
			loggingOut = false;
		}
	}

	onMount(() => {
		void loadPlans();
	});
</script>

<svelte:head>
	<title>{pending.metaTitle}</title>
	<meta name="description" content={pending.metaDescription} />
</svelte:head>

<div class="app-frame flex min-h-dvh flex-col bg-surface-board">
	<PageHeader title={pending.headerTitle} back={false} />

	<main class="safe-pb-page flex flex-1 flex-col gap-4 px-4 pt-4">
		<Card tone="default">
			<section class="flex flex-col gap-2">
				<h2 class="m-0 text-17 font-semibold text-ink">{pending.registeredTitle}</h2>
				<p class="m-0 text-15 text-ink-2">{pending.registeredDescription}</p>
			</section>
		</Card>

		<InlineBanner
			tone="info"
			title={pending.contactTitle}
			description={pending.contactDescription(supportHotline.number)}
		/>

		<Card tone="default">
			<section class="flex flex-col gap-4">
				<h2 class="m-0 text-17 font-semibold text-ink">{pending.plansTitle}</h2>
				{#if loading}
					<p role="status" class="m-0 text-15 text-ink-2">{pending.loadingPlans}</p>
				{:else if loadError}
					<ErrorState
						title={pending.loadPlansErrorTitle}
						description={loadError}
						actionLabel={pending.retry}
						onAction={() => void loadPlans()}
					/>
				{:else if plans.length > 0}
					<div class="flex flex-col gap-2">
						{#each plans as plan (plan.id)}
							<div class="flex flex-col gap-1 rounded-card border border-card-border p-3.5">
								<div class="flex items-start justify-between gap-3">
									<h3 class="m-0 text-16 font-semibold text-ink">{plan.name}</h3>
									<span class="shrink-0 text-15 font-semibold text-ink">
										{copy.pricePerMonth(formatVnd(plan.monthlyPriceVnd))}
									</span>
								</div>
								<p class="m-0 text-14 text-ink-2">
									{copy.planLimits(
										limitText(plan.questionLimit),
										limitText(plan.scanLimit)
									)}
								</p>
								{#if plan.description}
									<p class="m-0 text-14 text-ink-2">{plan.description}</p>
								{/if}
							</div>
						{/each}
					</div>
				{:else}
					<EmptyState
						title={pending.noPlans}
						description={pending.noPlansDescription(supportHotline.number)}
					/>
				{/if}
			</section>
		</Card>

		{#if checkMessage}
			<p role="status" class="m-0 text-14 text-ink-2">{checkMessage}</p>
		{/if}
		{#if checkError}
			<p role="alert" class="m-0 text-14 text-red-600">{checkError}</p>
		{/if}

		<Button
			variant="primary"
			size="l"
			full
			loading={checking}
			onclick={() => void checkActivation()}
		>
			{checking ? pending.checking : pending.checkButton}
		</Button>
		<Button
			variant="tonal-green"
			size="l"
			full
			loading={loggingOut}
			onclick={() => void handleLogout()}
		>
			{loggingOut ? pending.loggingOut : pending.logout}
		</Button>
	</main>
</div>
