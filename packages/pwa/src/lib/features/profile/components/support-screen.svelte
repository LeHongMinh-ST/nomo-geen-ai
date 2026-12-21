<script lang="ts">
	import { Icon, PageHeader } from '#lib/components';
	import { profileRoutes, supportCopy } from '../constants';
</script>

<svelte:head>
	<title>{supportCopy.metaTitle}</title>
	<meta name="description" content={supportCopy.metaDescription} />
</svelte:head>

<div class="app-frame flex min-h-dvh flex-col bg-surface-board">
	<PageHeader title={supportCopy.headerTitle} backHref={profileRoutes.profile} />

	<main class="safe-pb-page flex flex-1 flex-col px-4 pt-4">
		<a
			href={supportCopy.hotlineHref}
			class="flex min-h-[72px] items-center gap-3 rounded-[22px] bg-white px-4 py-3.5 transition-transform active:scale-[0.99]"
			style="box-shadow: 0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07)"
		>
			<span
				class="flex size-11 shrink-0 items-center justify-center rounded-pill bg-white text-green-700"
				style="box-shadow: inset 0 0 0 1.5px #D6EEDC"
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
