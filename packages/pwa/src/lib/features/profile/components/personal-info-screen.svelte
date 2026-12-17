<script lang="ts">
	import { Button, Card, Icon, PageHeader, Toast } from '#lib/components';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { personalInfoCopy, profileRoutes } from '../constants';

	let toastOpen = $state(false);
	let toastMessage = $state('');

	function notify(message: string): void {
		toastMessage = message;
		toastOpen = true;
	}

	function editByVoice(): void {
		void goto(`${resolve(profileRoutes.voice)}?q=${encodeURIComponent(personalInfoCopy.editPrompt)}`);
	}
</script>

<svelte:head>
	<title>{personalInfoCopy.metaTitle}</title>
	<meta name="description" content={personalInfoCopy.metaDescription} />
</svelte:head>

<div class="app-frame flex min-h-dvh flex-col bg-surface-board">
	<PageHeader
		title={personalInfoCopy.headerTitle}
		backHref={profileRoutes.profile}
		class="bg-surface-board"
	/>

	<main class="safe-pb-page flex flex-1 flex-col items-center px-5 pt-7">
		<span
			class="flex size-[88px] items-center justify-center rounded-pill bg-mint-50 text-32 font-semibold text-green-700"
			aria-hidden="true">{personalInfoCopy.avatarInitial}</span
		>
		<button
			type="button"
			class="mt-1 inline-flex min-h-11 items-center rounded-pill bg-transparent px-3 text-14 font-medium text-green-700 transition-transform active:scale-95"
			onclick={() => notify(personalInfoCopy.toasts.avatarPending)}
		>
			{personalInfoCopy.changeAvatar}
		</button>

		<Card class="mt-2 w-full rounded-[22px] p-0 shadow-lift-1">
			{#each personalInfoCopy.fields as field, index (field.id)}
				<div
					class={index > 0 ? 'flex flex-col gap-0.5 border-t border-line-soft px-4 py-3' : 'flex flex-col gap-0.5 px-4 py-3'}
				>
					<span class="text-13 leading-[18px] text-ink-2">{field.label}</span>
					<span class="text-16 leading-6 font-medium text-ink">{field.value}</span>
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

	<Toast bind:open={toastOpen} message={toastMessage} />
</div>
