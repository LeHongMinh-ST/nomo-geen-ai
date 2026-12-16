<script lang="ts">
	import { cn } from '#lib/utils/cn';
	import Icon from './Icon.svelte';
	import type { ProgressStep } from './types';

	interface Props {
		steps: ProgressStep[];
		class?: string;
	}

	let { steps, class: className = '' }: Props = $props();
</script>

<ol class={cn('m-0 flex list-none flex-col gap-3 p-0', className)}>
	{#each steps as step, index (step.label)}
		{@const status = step.status ?? 'pending'}
		<li class="flex items-start gap-3">
			<span class="flex flex-col items-center gap-1 self-stretch">
				<span
					class={cn(
						'flex size-7 shrink-0 items-center justify-center rounded-pill text-13 font-semibold',
						status === 'done' && 'bg-green-action text-white',
						status === 'active' && 'bg-mint-100 text-green-700 ring-2 ring-green-action',
						status === 'pending' && 'bg-surface-fill text-ink-disabled'
					)}
				>
					{#if status === 'done'}
						<Icon name="check" size={14} strokeWidth={3} />
					{:else}
						{index + 1}
					{/if}
				</span>
				{#if index < steps.length - 1}
					<span class="w-px flex-1 bg-line" aria-hidden="true"></span>
				{/if}
			</span>
			<div class="flex min-w-0 flex-1 flex-col gap-0.5 pt-0.5">
				<span
					class={cn(
						'text-15',
						status === 'active' ? 'font-semibold text-ink' : status === 'done' ? 'text-ink' : 'text-ink-disabled'
					)}
				>
					{step.label}
				</span>
				{#if step.description}
					<span class="type-caption text-ink-2">{step.description}</span>
				{/if}
			</div>
		</li>
	{/each}
</ol>
