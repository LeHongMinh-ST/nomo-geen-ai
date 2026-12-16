<script lang="ts">
	import { Button, ButtonLink, Icon, type IconName } from '#lib/components';
	import { goBackTo } from '#lib/kernel/navigation/app-navigation';
	import { cn } from '#lib/utils/cn';
	import { resolve } from '$app/paths';
	import { setupDoneCopy, voiceRoutes } from '../constants';
	import { getSetupProfile } from '../setup-profile';

	interface SummaryRow {
		key: string;
		icon: IconName;
		title: string;
		detail: string;
		tileClass: string;
	}

	const profile = getSetupProfile();

	const locationDetail = profile.location.city
		? `${profile.location.city} · ${setupDoneCopy.weatherHint}`
		: setupDoneCopy.weatherHint;

	const rows: SummaryRow[] = [
		{
			key: 'location',
			icon: 'vi-tri',
			title: profile.location.place,
			detail: locationDetail,
			tileClass: 'bg-white shadow-inset-ring',
		},
		...(profile.crops.length
			? [
					{
						key: 'crops',
						icon: 'trong-trot' as IconName,
						title: profile.areaLabel,
						detail: profile.crops.join(', '),
						tileClass: 'bg-mint-50',
					},
				]
			: []),
		...profile.animals.map((animal) => ({
			key: `animal-${animal.name}`,
			icon: 'ga' as IconName,
			title:
				animal.name === 'Gà' && animal.count
					? `Gà ta · ${animal.count} con`
					: animal.label,
			detail: animal.detail,
			tileClass: 'bg-mint-50',
		})),
		...profile.ponds.map((pond) => ({
			key: `pond-${pond.name}`,
			icon: 'ca' as IconName,
			title: pond.name,
			detail: pond.detail,
			tileClass: 'bg-mint-50',
		})),
	];
</script>

<svelte:head>
	<title>{setupDoneCopy.title} — NomoGreen AI</title>
	<meta name="description" content={setupDoneCopy.metaDescription} />
</svelte:head>

<div class="app-frame flex min-h-dvh flex-col bg-white">
	<main
		class="flex flex-1 flex-col px-5 pt-[max(72px,calc(env(safe-area-inset-top,0px)+28px))] pb-[max(34px,calc(env(safe-area-inset-bottom,0px)+20px))]"
	>
		<span
			class="flex size-[72px] items-center justify-center self-center rounded-pill bg-mint-100 text-green-700"
		>
			<Icon name="check" size={36} strokeWidth={2.6} />
		</span>
		<h1 class="m-0 mt-[18px] text-center text-26 leading-[34px] font-semibold text-ink">
			{setupDoneCopy.title}
		</h1>
		<p class="m-0 mt-1.5 text-center text-17 leading-[25px] text-ink-3">
			{setupDoneCopy.body}<br />{setupDoneCopy.bodyHint}
		</p>

		<section class="mt-[22px] rounded-[22px] border-[1.5px] border-card-border-soft px-4 py-0.5">
			{#each rows as row, index (row.key)}
				<div
					class={cn(
						'flex items-center gap-3 py-3',
						index < rows.length - 1 && 'border-b border-line-soft'
					)}
				>
					<span
						class={cn(
							'flex size-11 shrink-0 items-center justify-center rounded-icon-tile-sm text-green-700',
							row.tileClass
						)}
					>
						<Icon name={row.icon} size={22} strokeWidth={1.75} />
					</span>
					<span class="flex min-w-0 flex-1 flex-col">
						<b class="text-17 leading-6 font-semibold text-ink">{row.title}</b>
						<span class="text-14 leading-5 text-ink-2">{row.detail}</span>
					</span>
				</div>
			{/each}
		</section>

		<div class="mt-auto flex flex-col gap-2.5 pt-6">
			<Button
				variant="primary"
				size="l"
				full
				class="h-[58px] text-18"
				onclick={() => goBackTo(resolve(voiceRoutes.home))}
			>
				{setupDoneCopy.homeCta}
			</Button>
			<ButtonLink
				variant="tonal-green"
				size="l"
				full
				href={resolve(voiceRoutes.setup)}
				class="h-[54px] text-17"
			>
				<Icon name="giong-noi" size={20} strokeWidth={2} />
				{setupDoneCopy.editCta}
			</ButtonLink>
		</div>
	</main>
</div>
