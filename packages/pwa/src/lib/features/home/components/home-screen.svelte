<script lang="ts">
	import { Badge, Button, ButtonLink, Card, HeaderLandscape, Icon, PotPlant } from '#lib/components';
	import { installManager } from '#lib/pwa/install.svelte';
	import { asset, resolve } from '$app/paths';
	import { homeCopy, homeRoutes } from '../constants';

	const designSystemHref = resolve(homeRoutes.designSystem);
</script>

<svelte:head>
	<title>{homeCopy.title}</title>
	<meta name="description" content={homeCopy.metaDescription} />
</svelte:head>

<div class="app-frame flex min-h-dvh flex-col">
	<div class="relative h-[236px] shrink-0 overflow-hidden bg-white">
		<HeaderLandscape class="absolute top-0 left-0 h-[200px] w-full" />
		<div class="safe-top-row absolute right-3.5 left-3.5 flex items-center justify-between">
			<span class="flex size-11 items-center justify-center rounded-pill bg-white shadow-lift-sm">
				<Icon name="leaf" size={22} strokeWidth={1.75} class="text-green-action" />
			</span>
			<img
				src={asset('logo-nomogreen-wordmark.webp')}
				alt={homeCopy.logoAlt}
				width="167"
				height="30"
				class="block h-[30px] w-[167px]"
			/>
			<span class="size-11" aria-hidden="true"></span>
		</div>
	</div>

	<main class="safe-pb-page flex flex-1 flex-col gap-5 px-4">
		<div class="flex flex-col items-center gap-2 text-center">
			<PotPlant size={200} class="h-auto w-[200px]" />
			<h1 class="type-display m-0 text-ink">{homeCopy.title}</h1>
			<p class="type-body m-0 max-w-[320px] text-ink-2">{homeCopy.description}</p>
		</div>

		<Card class="flex flex-col gap-3">
			<div class="flex items-center justify-between gap-3">
				<span class="text-17 font-semibold text-ink">{homeCopy.setupTitle}</span>
				<Badge tone="safe">{homeCopy.readyBadge}</Badge>
			</div>
			<div class="grid grid-cols-2 gap-2 type-caption text-ink-2">
				{#each homeCopy.techStack as item (item)}
					<span>{item}</span>
				{/each}
			</div>
			<ButtonLink variant="primary" size="l" full href={designSystemHref}>
				<Icon name="nhan-dien" size={24} strokeWidth={1.75} />
				{homeCopy.actions.viewDesignSystem}
			</ButtonLink>
			<ButtonLink variant="tonal-green" size="m" full href={designSystemHref}>
				{homeCopy.actions.viewDesignSystemHint}
			</ButtonLink>
			{#if installManager.canInstall}
				<Button
					variant="secondary"
					size="l"
					full
					onclick={() => {
						void installManager.install();
					}}
				>
					<Icon name="download" size={24} strokeWidth={1.75} />
					{homeCopy.actions.installApp}
				</Button>
			{:else if installManager.showIosInstallHint}
				<p class="type-caption m-0 text-ink-2">{homeCopy.iosInstallHint}</p>
			{/if}
		</Card>
	</main>
</div>
