<script lang="ts">
	import { cubicIn, cubicOut } from 'svelte/easing';
	import type { TransitionConfig } from 'svelte/transition';
	import { Button, TextLink } from '#lib/components';
	import { goto } from '$app/navigation';
	import { asset, resolve } from '$app/paths';
	import aiScan from '../assets/ai-scan.webp';
	import familyMeal from '../assets/family-meal.webp';
	import safetyHarvest from '../assets/safety-harvest.webp';
	import {
		ONBOARDING_SLIDE_COUNT,
		type OnboardingSlideId,
		type OnboardingStep,
		onboardingCopy,
		onboardingRoutes,
		onboardingSlides,
		splashCopy,
	} from '../constants';
	import OnboardingDots from './onboarding-dots.svelte';
	import SplashScenery from './splash-scenery.svelte';

	let step = $state<OnboardingStep>('splash');

	const prefersReducedMotion = (): boolean =>
		typeof window !== 'undefined' &&
		window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	function stepIn(
		_node: Element,
		{ duration = 280 }: { duration?: number } = {},
	): TransitionConfig {
		if (prefersReducedMotion()) return { duration: 0 };
		return {
			duration,
			easing: cubicOut,
			css: (t) =>
				`opacity: ${t}; transform: translate3d(0, ${(1 - t) * 8}px, 0) scale(${0.985 + t * 0.015});`,
		};
	}

	function stepOut(
		_node: Element,
		{ duration = 180 }: { duration?: number } = {},
	): TransitionConfig {
		if (prefersReducedMotion()) return { duration: 0 };
		return {
			duration,
			easing: cubicIn,
			css: (t) => `opacity: ${t};`,
		};
	}

	function textOut(
		_node: Element,
		{ duration = 140 }: { duration?: number } = {},
	): TransitionConfig {
		if (prefersReducedMotion()) return { duration: 0 };
		return {
			duration,
			easing: cubicOut,
			css: (t) => `opacity: ${t}; transform: translate3d(${(1 - t) * -14}px, 0, 0);`,
		};
	}

	const illustrations: Record<
		OnboardingSlideId,
		{ src: string; alt: string; panel: string }
	> = {
		ai: {
			src: aiScan,
			alt: 'Bàn tay cầm điện thoại chụp lá cây, chậu cây bên cạnh và thẻ trả lời',
			panel: 'linear-gradient(180deg, #F4FBFF 0%, #E2F4FD 48%, #CDEBF8 100%)',
		},
		safety: {
			src: safetyHarvest,
			alt: 'Vòng đếm 0 ngày cách ly bên giỏ rau an toàn có dấu tích xanh',
			panel: 'linear-gradient(180deg, #F4FCF9 0%, #E7F8F1 50%, #D8F1E7 100%)',
		},
		family: {
			src: familyMeal,
			alt: 'Cả gia đình quây quần quanh mâm cơm với rau, trứng và cá nhà trồng',
			panel: 'linear-gradient(180deg, #FFFDF8 0%, #FFF8EA 55%, #F9EED9 100%)',
		},
	};

	const view = $derived(step === 'splash' ? 'splash' : 'slides');
	const slideIndex = $derived(
		step === 'splash' ? 0 : onboardingSlides.findIndex((slide) => slide.id === step),
	);
	const slide = $derived(step === 'splash' ? undefined : onboardingSlides[slideIndex]);
	const progressDots = $derived(step === 'splash' ? 0 : slideIndex);

	function goToLogin(): void {
		void goto(resolve(onboardingRoutes.login));
	}

	function selectSlide(index: number): void {
		const next = onboardingSlides[index];
		if (next && next.id !== step) step = next.id;
	}

	function advance(): void {
		if (step === 'splash') {
			step = 'ai';
			return;
		}
		if (step === 'family') {
			goToLogin();
			return;
		}
		const nextIndex = slideIndex + 1;
		step = onboardingSlides[nextIndex]?.id ?? 'family';
	}
</script>

<svelte:head>
	<title>NomoGreen AI</title>
	<meta
		name="description"
		content="NomoGreen giúp ghi chép việc trồng trọt, chăn nuôi và gợi ý bữa ăn cho gia đình."
	/>
</svelte:head>

<div class="grid min-h-dvh">
	{#key view}
		{#if step === 'splash'}
			<div
				class="app-frame relative col-start-1 row-start-1 flex min-h-dvh flex-col items-center overflow-hidden bg-gradient-splash"
				out:stepOut|global
			>
		<span class="splash-aurora splash-aurora-a" aria-hidden="true"></span>
		<span class="splash-aurora splash-aurora-b" aria-hidden="true"></span>

		<div
			class="relative z-10 flex flex-col items-center px-6 text-center"
			style="padding-top: clamp(170px, calc(29.6dvh + env(safe-area-inset-top, 0px)), 270px)"
		>
			<div class="animate-splash-stage relative flex size-[104px] items-center justify-center">
				<span class="splash-halo" aria-hidden="true"></span>
				<span class="splash-ring" aria-hidden="true"></span>
				<span class="splash-ring splash-ring-2" aria-hidden="true"></span>
				<div
					class="animate-splash-tile relative z-10 flex size-[104px] items-center justify-center overflow-hidden rounded-[30px] bg-white shadow-splash"
				>
					<img
						src={asset('logo-nomogreen-mark.png')}
						alt=""
						width="54"
						height="64"
						class="animate-splash-mark relative z-10 block h-16 w-auto"
					/>
					<span class="splash-tile-shine" aria-hidden="true"></span>
				</div>
			</div>
			<img
				src={asset('logo-nomogreen-wordmark.webp')}
				alt={splashCopy.logoAlt}
				width="267"
				height="48"
				class="animate-splash-wordmark mt-5 block h-auto w-[267px] max-w-full"
			/>
			<p class="m-0 mt-4 text-17 leading-[25px] font-normal text-ink-3">
				{#each splashCopy.taglineLines as line, index (line)}
					{#if index > 0}{' '}{/if}<span
						class="animate-splash-line block"
						style={`--splash-delay: ${560 + index * 100}ms`}>{line}</span
					>
				{/each}
			</p>
		</div>

		<SplashScenery
			class="animate-splash-scenery pointer-events-none absolute inset-x-0 bottom-0 z-0 h-[126px] w-full"
		/>

		<div
			class="animate-splash-actions relative z-10 mt-auto flex w-full flex-col items-center px-6"
			style="padding-bottom: max(40px, calc(env(safe-area-inset-bottom, 0px) + 16px))"
		>
			<Button variant="primary" size="l" full class="h-[54px]" onclick={advance}>
				{splashCopy.continueLabel}
				<svg
					width="18"
					height="18"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
					aria-hidden="true"
					focusable="false"
				>
					<path d="M5 12h14M13 6l6 6-6 6" />
				</svg>
			</Button>
			<p class="m-0 mt-2 flex min-h-11 items-center justify-center gap-1.5 type-body text-ink-3">
				<span>{splashCopy.loginPrompt}</span>
				<TextLink tone="blue" class="min-h-11 font-semibold" onclick={goToLogin}>
					{splashCopy.loginAction}
				</TextLink>
			</p>
		</div>
	</div>
		{:else if slide}
			<div
				class="app-frame col-start-1 row-start-1 flex min-h-dvh flex-col overflow-x-hidden bg-white"
				in:stepIn|global
				out:stepOut|global
			>
				<div
					class="relative h-[61.5dvh] max-h-[560px] min-h-[420px] shrink-0 overflow-hidden rounded-b-[28px]"
				>
					<div
						class="flex h-full w-full transition-transform duration-[420ms] ease-[var(--ease-screen)] will-change-transform"
						style:transform={`translate3d(-${slideIndex * 100}%, 0, 0)`}
					>
						{#each onboardingSlides as item, index (item.id)}
							{@const art = illustrations[item.id]}
							<section
								class="relative h-full w-full shrink-0 overflow-hidden"
								style:background-image={art.panel}
								aria-hidden={index === slideIndex ? undefined : 'true'}
							>
								<div
									class="pointer-events-none absolute inset-x-0 bottom-2 z-0 flex justify-center px-3"
								>
									<img
										src={art.src}
										alt={art.alt}
										width="800"
										height="800"
										class="block h-auto w-full max-w-[366px] transition-transform duration-[760ms] ease-[var(--ease-screen)] will-change-transform {index ===
										slideIndex
											? 'scale-100'
											: 'scale-[1.08]'}"
									/>
								</div>
							</section>
						{/each}
					</div>

					<div
						class="safe-top-onboarding absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-3 px-5"
					>
						<img
							src={asset('logo-nomogreen-wordmark.webp')}
							alt={splashCopy.logoAlt}
							width="128"
							height="23"
							class="block h-[23px] w-[128px]"
						/>
						<button
							type="button"
							onclick={goToLogin}
							class="inline-flex min-h-11 items-center justify-center rounded-pill bg-white px-4 text-15 font-medium text-ink shadow-lift-sm transition-transform duration-150 active:scale-[0.98]"
						>
							{onboardingCopy.skip}
						</button>
					</div>
				</div>

				<div class="safe-pb-onboarding flex flex-1 flex-col items-center px-5 pt-5">
					<OnboardingDots
						active={progressDots}
						count={ONBOARDING_SLIDE_COUNT}
						onSelect={selectSlide}
					/>
					<div class="mt-4 grid w-full max-w-[330px] justify-items-center">
						{#key step}
							<div
								class="col-start-1 row-start-1 flex flex-col items-center"
								out:textOut|global
							>
								<h1 class="animate-slide-title type-screen-title m-0 text-center text-ink">
									{slide.title}
								</h1>
								<p class="animate-slide-body type-body m-0 mt-3 text-center text-ink-2">
									{slide.body}
								</p>
							</div>
						{/key}
					</div>
					<div class="mt-auto w-full pt-6">
						<Button variant="primary" size="l" full onclick={advance}>{slide.cta}</Button>
					</div>
				</div>
			</div>
		{/if}
	{/key}
</div>
