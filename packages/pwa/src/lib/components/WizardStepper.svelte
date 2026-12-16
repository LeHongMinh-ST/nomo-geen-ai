<script lang="ts">
	import { cn } from '#lib/utils/cn';
	import type { WizardStep } from './types';

	interface Props {
		steps: WizardStep[];
		current: number;
		onStepClick?: (index: number) => void;
		class?: string;
	}

	let { steps, current, onStepClick, class: className = '' }: Props = $props();
	const activeIndex = $derived(Math.min(Math.max(current, 0), Math.max(steps.length - 1, 0)));
</script>

<nav aria-label="Các bước" class={cn('flex flex-col gap-2', className)}>
	<div class="flex items-center gap-2">
		<span class="type-caption font-medium text-green-700">
			Bước {activeIndex + 1}/{steps.length}
		</span>
		{#if steps[activeIndex]?.optional}
			<span class="type-caption rounded-pill bg-surface-fill px-2 py-0.5 text-ink-2">Có thể bỏ qua</span>
		{/if}
	</div>
	<ol class="m-0 flex list-none items-start gap-1.5 p-0">
		{#each steps as step, index (step.value)}
			<li class="flex min-w-0 flex-1 flex-col gap-1">
				<button
					type="button"
					disabled={!onStepClick || index > activeIndex}
					aria-current={index === activeIndex ? 'step' : undefined}
					aria-label={`Bước ${index + 1}: ${step.label}`}
					class="flex min-h-4 w-full items-center p-0 disabled:cursor-default"
					onclick={() => onStepClick?.(index)}
				>
					<span
						class={cn(
							'block h-1.5 w-full rounded-pill transition-colors',
							index <= activeIndex ? 'bg-green-action' : 'bg-line'
						)}
					></span>
				</button>
				<span
					class={cn(
						'truncate type-caption',
						index === activeIndex ? 'font-medium text-ink' : 'text-ink-disabled'
					)}
				>
					{step.label}
				</span>
			</li>
		{/each}
	</ol>
</nav>
