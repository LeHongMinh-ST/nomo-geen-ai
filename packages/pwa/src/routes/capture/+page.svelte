<script lang="ts">
	import { CaptureScreen } from '#lib/features/capture';
	import { DiagnosisScreen } from '#lib/features/diagnosis';
	import { page } from '$app/state';

	const caseId = $derived(page.url.searchParams.get('case')?.trim() ?? '');
</script>

{#if caseId}
	{#key caseId}
		<DiagnosisScreen />
	{/key}
{:else}
	<CaptureScreen />
{/if}
