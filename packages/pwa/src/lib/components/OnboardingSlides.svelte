<script lang="ts">
	import { cn } from '#lib/utils/cn';
	import Button from './Button.svelte';
	import CarouselDots from './CarouselDots.svelte';

	interface Slide {
		title: string;
		description: string;
	}

	interface Props {
		slides: Slide[];
		finishLabel?: string;
		skipLabel?: string;
		class?: string;
		onFinish?: () => void;
		onSkip?: () => void;
	}

	let {
		slides,
		finishLabel = 'Bắt đầu',
		skipLabel = 'Bỏ qua',
		class: className = '',
		onFinish,
		onSkip
	}: Props = $props();

	let current = $state(0);
	const slide = $derived(slides[current]);
	const isLast = $derived(current === slides.length - 1);

	function next() {
		if (isLast) onFinish?.();
		else current += 1;
	}
</script>

<div class={cn('flex min-h-dvh flex-col justify-between bg-gradient-splash px-5', className)}>
	<div class="safe-top-onboarding flex flex-col gap-3">
		<div class="flex justify-end">
			<button type="button" class="min-h-11 px-2 text-15 text-ink-2" onclick={onSkip}>{skipLabel}</button>
		</div>
		{#if slide}
			<div class="flex flex-col items-center gap-3 text-center">
				<h1 class="type-title m-0 text-ink">{slide.title}</h1>
				<p class="type-body-l m-0 max-w-[320px] text-ink-3">{slide.description}</p>
			</div>
		{/if}
	</div>
	<div class="safe-pb-onboarding flex flex-col gap-4">
		<CarouselDots count={slides.length} {current} onselect={(index) => (current = index)} />
		<Button
			variant="primary"
			size="l"
			full
			class="bg-[#1E8B3C] active:bg-[#166E2F]"
			style="box-shadow: 0 4px 12px rgba(30,139,60,0.28)"
			onclick={next}>{isLast ? finishLabel : 'Tiếp tục'}</Button
		>
	</div>
</div>
