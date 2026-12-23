<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { authState } from '#lib/features/auth';
	import {
		diagnosisMediaSignedUrlQueryOptions,
		previewUrlForBlob,
		revokePreviewUrl,
	} from '#lib/features/diagnosis';
	import { aiCenterCopy } from '../ai-center-constants';
	import type { AssistantTurn } from '../assistant-conversation';

	interface Props {
		turn: AssistantTurn;
	}

	let { turn }: Props = $props();

	const copy = aiCenterCopy.diagnosis;
	const photo = $derived(turn.photo);
	// The photo just taken is shown at once; a reopened conversation loads it.
	const mediaId = $derived(photo ? '' : (turn.diagnosis?.case?.mediaIds[0] ?? ''));
	const mediaQuery = createQuery(() =>
		diagnosisMediaSignedUrlQueryOptions(
			authState.session?.household.householdId ?? null,
			mediaId,
		),
	);
	let previewUrl = $state('');
	$effect(() => {
		if (!photo) return;
		const url = previewUrlForBlob(photo);
		previewUrl = url;
		return () => {
			previewUrl = '';
			revokePreviewUrl(url);
		};
	});
	const photoUrl = $derived(previewUrl || (mediaId ? (mediaQuery.data?.url ?? '') : ''));
</script>

<div
	data-user-turn
	class="flex w-60 max-w-full flex-col gap-1.5 self-end rounded-[20px_20px_6px_20px] bg-green-600 p-1.5 text-white"
>
	<span class="px-2 pt-1 text-12 opacity-85">{aiCenterCopy.voiceScreen.userAsk}</span>
	{#if photoUrl}
		<img
			src={photoUrl}
			alt={copy.uploadedPhotoAlt}
			class="h-44 w-full rounded-block object-cover"
		/>
	{:else}
		<div
			role="img"
			aria-label={mediaQuery.isError ? copy.mediaLoadError : copy.mediaLoading}
			class="flex h-44 w-full items-center justify-center rounded-block bg-white/15 px-3 text-center text-14"
		>
			{mediaQuery.isError ? copy.mediaLoadError : ''}
		</div>
	{/if}
</div>
