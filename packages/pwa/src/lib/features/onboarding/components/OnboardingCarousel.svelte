<script lang="ts">
	import { Button, CarouselDots } from '#lib/components';
	import { cn } from '#lib/utils/cn';
	import { onboardingFlowCopy, onboardingSlides } from '../constants';
	import type { OnboardingCarouselSlide } from '../types';

	interface Props {
		slides?: readonly OnboardingCarouselSlide[];
		current?: number;
		finishLabel?: string;
		skipLabel?: string;
		showSkip?: boolean;
		disabled?: boolean;
		class?: string;
		onchange?: (index: number) => void;
		onfinish?: () => void;
		onskip?: () => void;
	}

	const defaultSlides: OnboardingCarouselSlide[] = onboardingSlides.map((slide) => ({
		id: slide.id,
		title: slide.title,
		description: slide.body,
		cta: slide.cta,
	}));

	let {
		slides = defaultSlides,
		current = $bindable(0),
		finishLabel = onboardingFlowCopy.carousel.finish,
		skipLabel = onboardingFlowCopy.carousel.skip,
		showSkip = true,
		disabled = false,
		class: className = '',
		onchange,
		onfinish,
		onskip
	}: Props = $props();

	const safeCurrent = $derived(
		slides.length === 0 ? 0 : Math.min(Math.max(0, current), slides.length - 1)
	);
	const slide = $derived(slides[safeCurrent]);
	const isLast = $derived(safeCurrent >= slides.length - 1);

	function goTo(index: number) {
		if (disabled || slides.length === 0) return;
		const next = Math.min(Math.max(0, index), slides.length - 1);
		if (next === safeCurrent) return;
		current = next;
		onchange?.(next);
	}

	function next() {
		if (disabled) return;
		if (isLast) {
			onfinish?.();
			return;
		}
		goTo(safeCurrent + 1);
	}

	function previous() {
		if (safeCurrent > 0) goTo(safeCurrent - 1);
	}
</script>

<section
	class={cn(
		'flex min-h-dvh flex-col justify-between bg-gradient-splash px-5',
		className
	)}
	aria-label={onboardingFlowCopy.carousel.sectionLabel}
>
	<div class="safe-top-onboarding flex flex-col gap-3">
		<div class="flex items-center justify-between gap-2">
			{#if safeCurrent > 0}
				<button
					type="button"
					disabled={disabled}
					class="inline-flex min-h-11 items-center rounded-pill px-2 text-15 text-ink-2 disabled:opacity-50"
					onclick={previous}
				>
					{onboardingFlowCopy.carousel.previous}
				</button>
			{:else}
				<span class="size-11" aria-hidden="true"></span>
			{/if}
			{#if showSkip && onskip}
				<button
					type="button"
					disabled={disabled}
					class="min-h-11 rounded-pill px-2 text-15 text-ink-2 disabled:opacity-50"
					onclick={() => !disabled && onskip?.()}
				>
					{skipLabel}
				</button>
			{:else}
				<span class="size-11" aria-hidden="true"></span>
			{/if}
		</div>

		{#if slide}
			<section
				aria-roledescription="slide"
				aria-label={onboardingFlowCopy.carousel.stepLabel(safeCurrent + 1, slides.length)}
				class="flex flex-col items-center gap-3 text-center motion-safe:animate-fade-in"
			>
				<p class="m-0 type-caption text-ink-2">
					{onboardingFlowCopy.carousel.stepLabel(safeCurrent + 1, slides.length)}
				</p>
				<h1 class="type-title m-0 text-ink">{slide.title}</h1>
				<p class="type-body-l m-0 max-w-[320px] text-ink-3">{slide.description}</p>
			</section>
		{/if}
	</div>

	<div class="safe-pb-onboarding flex flex-col gap-4">
		<CarouselDots
			count={slides.length}
			current={safeCurrent}
			onselect={(index) => goTo(index)}
		/>
		<Button
			variant="primary"
			size="l"
			full
			class="bg-[#3F7D3A] active:bg-[#356b31]"
			style="box-shadow: 0 6px 14px rgba(63,125,58,0.3)"
			disabled={disabled || slides.length === 0 || (isLast && !onfinish)}
			onclick={next}
		>
			{isLast ? (slide?.cta ?? finishLabel) : onboardingFlowCopy.carousel.next}
		</Button>
	</div>
</section>
