<script lang="ts">
	import { Badge } from '#lib/components';
	import { diagnosisCopy } from '../constants';

	interface Props {
		observation: { seen: string; possibleCauses: string[] };
	}

	let { observation }: Props = $props();
	const copy = diagnosisCopy.retake.observation;
</script>

<section class="flex flex-col items-start gap-2 rounded-block bg-white p-3 text-ink">
	<h3 class="type-caption m-0 font-semibold text-ink-2">{copy.title}</h3>
	<p class="type-body m-0">{observation.seen}</p>
	{#if observation.possibleCauses.length > 0}
		<div class="type-body">
			<p class="m-0 font-semibold">{copy.causes}</p>
			<ul class="m-0 list-disc pl-5">
				{#each observation.possibleCauses as cause (cause)}
					<li>{cause}</li>
				{/each}
			</ul>
		</div>
	{/if}
	<Badge tone="warn" compact>{copy.badge}</Badge>
</section>
