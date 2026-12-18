<script lang="ts">
	import { Icon, PageHeader } from '#lib/components';
	import { profileRoutes, supportCopy } from '../constants';
</script>

<svelte:head>
	<title>{supportCopy.metaTitle}</title>
	<meta name="description" content={supportCopy.metaDescription} />
</svelte:head>

<div class="app-frame flex min-h-dvh flex-col bg-surface-board">
	<PageHeader title={supportCopy.headerTitle} backHref={profileRoutes.profile} class="bg-surface-board" />

	<main class="safe-pb-page flex flex-1 flex-col px-5 pt-5">
		<a
			href={supportCopy.hotlineHref}
			class="flex min-h-[72px] items-center gap-3 rounded-[22px] border border-card-border-soft bg-white px-4 py-3.5 shadow-lift-1 transition-transform active:scale-[0.99]"
		>
			<span
				class="flex size-11 shrink-0 items-center justify-center rounded-pill bg-mint-50 text-green-700"
			>
				<Icon name="chuyen-gia" size={22} strokeWidth={1.8} />
			</span>
			<span class="flex min-w-0 flex-1 flex-col gap-0.5">
				<span class="text-16 leading-6 font-semibold text-ink">{supportCopy.hotlineTitle}</span>
				<span class="text-13 leading-[18px] text-ink-2">{supportCopy.hotlineNote}</span>
			</span>
		</a>

		<p class="m-0 pt-6 text-center text-13 leading-[18px] text-ink-2">{supportCopy.version}</p>
	</main>
</div>
