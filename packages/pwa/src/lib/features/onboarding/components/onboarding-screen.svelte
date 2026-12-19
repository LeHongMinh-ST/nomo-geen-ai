<script lang="ts">
	import { cubicIn, cubicOut } from 'svelte/easing';
	import type { TransitionConfig } from 'svelte/transition';
	import { Button } from '#lib/components';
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

	let step = $state<OnboardingStep>('splash');

	const prefersReducedMotion = (): boolean =>
		typeof window !== 'undefined' &&
		window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	// Màn mở app tự chuyển vào 3 trang onboarding sau khi icon + chữ hiện xong.
	$effect(() => {
		if (step !== 'splash') return;
		if (typeof window === 'undefined' || prefersReducedMotion()) return;
		const timer = window.setTimeout(() => {
			if (step === 'splash') step = 'ai';
		}, 2600);
		return () => window.clearTimeout(timer);
	});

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
				class="ng-frame ng-opening col-start-1 row-start-1"
				style="background:linear-gradient(180deg, rgb(230,240,226) 0%, rgb(244,248,241) 60%, rgb(244,248,241) 100%);"
				out:stepOut|global
			>
				<button
					type="button"
					class="ng-btn ng-opening-hit"
					aria-label="Bắt đầu giới thiệu"
					onclick={() => (step = 'ai')}
				></button>
				<svg
					class="ng-opening-art"
					width="390"
					height="844"
					viewBox="0 0 390 844"
					aria-hidden="true"
				>
					<circle
						class="ng-open-sun ng-open-sun-a"
						cx="195"
						cy="330"
						r="150"
						fill="#F5B82E"
						opacity="0.12"
					></circle>
					<circle
						class="ng-open-sun ng-open-sun-b"
						cx="195"
						cy="330"
						r="96"
						fill="#F5B82E"
						opacity="0.18"
					></circle>
					<path
						class="ng-open-hill ng-open-hill-a"
						d="M0 640 Q100 612 200 634 T390 628 L390 844 L0 844 Z"
						fill="#CFE5C6"
						opacity="0.8"
					></path>
					<path
						class="ng-open-hill ng-open-hill-b"
						d="M0 678 Q120 662 230 676 T390 672 L390 844 L0 844 Z"
						fill="#B5D9A8"
					></path>
				</svg>

				<div class="ng-opening-content">
					<div
						style="position:absolute;left:0;right:0;top:300px;display:flex;justify-content:center;"
					>
						<svg
							class="ng-open-logo"
							width="104"
							height="104"
							viewBox="0 0 104 104"
							role="img"
							aria-label={splashCopy.logoAlt}
						>
							<circle cx="52" cy="52" r="50" fill="#6AAE4F"></circle>
							<path
								d="M36 68 V36 L68 68 V36"
								fill="none"
								stroke="#FFFFFF"
								stroke-width="7"
								stroke-linecap="round"
								stroke-linejoin="round"
							></path>
						</svg>
					</div>

					<div
						class="ng-opening-word"
						style="position:absolute;left:0;right:0;top:428px;text-align:center;font-size:30px;font-weight:800;line-height:1.1;"
					>
						<span class="ng-open-word-a" style="color:rgb(47,95,168);">NOMO</span>{' '}<span
							class="ng-open-word-b"
							style="color:rgb(106,174,79);">GREEN</span
						>{' '}<span class="ng-open-word-c" style="color:rgb(51,67,47);">AI</span>
					</div>

					<div
						class="ng-opening-tag"
						style="position:absolute;left:24px;right:24px;top:472px;text-align:center;font-size:16px;color:rgb(74,92,71);"
					>
						{splashCopy.tagline}
					</div>
				</div>

				<div
					style="position:absolute;left:0;right:0;bottom:120px;display:flex;justify-content:center;gap:8px;z-index:3;pointer-events:auto;"
				>
					{#each onboardingSlides as item, index (item.id)}
						<button
							type="button"
							class="ng-btn ng-open-dot"
							aria-label={`Màn giới thiệu ${index + 1}`}
							onclick={() => selectSlide(index)}
						></button>
					{/each}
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
						<Button
							variant="primary"
							size="l"
							full
							class="bg-[#3F7D3A] active:bg-[#356b31]"
							style="box-shadow: 0 6px 14px rgba(63,125,58,0.3)"
							onclick={advance}>{slide.cta}</Button
						>
					</div>
				</div>
			</div>
		{/if}
	{/key}
</div>

<style>
	.ng-opening-hit {
		position: absolute;
		inset: 0;
		z-index: 1;
	}

	.ng-opening-art {
		position: absolute;
		left: 0;
		top: 0;
		z-index: 0;
		pointer-events: none;
		animation: ng-open-sunrise 1000ms ease-out 200ms both;
	}

	.ng-opening-content {
		position: absolute;
		inset: 0;
		z-index: 2;
		pointer-events: none;
	}

	.ng-open-dot {
		width: 9px;
		height: 9px;
		border-radius: 50%;
		background: rgb(63, 125, 58);
		animation: ng-open-dot 1.2s ease-in-out infinite;
	}

	.ng-open-dot:nth-child(2) {
		animation-delay: 0.2s;
	}

	.ng-open-dot:nth-child(3) {
		animation-delay: 0.4s;
	}

	.ng-open-sun {
		transform-box: fill-box;
		transform-origin: center;
	}

	.ng-open-sun-a {
		animation:
			ng-open-sun-pop 1000ms cubic-bezier(0.22, 1, 0.36, 1) 120ms both,
			ng-open-sun-breathe 3600ms ease-in-out 1300ms infinite alternate;
	}

	.ng-open-sun-b {
		animation:
			ng-open-sun-pop 1000ms cubic-bezier(0.22, 1, 0.36, 1) 220ms both,
			ng-open-sun-breathe 3600ms ease-in-out 1400ms infinite alternate;
	}

	.ng-open-hill {
		animation: ng-open-hill-in 900ms cubic-bezier(0.22, 1, 0.36, 1) 180ms both;
	}

	.ng-open-hill-b {
		animation-delay: 260ms;
	}

	.ng-open-logo {
		animation: ng-open-logo 800ms cubic-bezier(0.22, 1, 0.36, 1) 80ms both;
		will-change: transform, opacity;
	}

	.ng-open-word-a,
	.ng-open-word-b,
	.ng-open-word-c {
		display: inline-block;
		animation: ng-open-word 620ms cubic-bezier(0.22, 1, 0.36, 1) both;
		will-change: transform, opacity;
	}

	.ng-open-word-a {
		animation-delay: 360ms;
	}

	.ng-open-word-b {
		animation-delay: 450ms;
	}

	.ng-open-word-c {
		animation-delay: 540ms;
	}

	.ng-opening-tag {
		animation: ng-open-tag 600ms cubic-bezier(0.22, 1, 0.36, 1) 720ms both;
		will-change: transform, opacity;
	}

	@keyframes ng-open-sunrise {
		from {
			opacity: 0;
			transform: translateY(12px);
		}
		to {
			opacity: 0.5;
			transform: translateY(0);
		}
	}

	@keyframes ng-open-sun-pop {
		from {
			transform: scale(0.42);
		}
		to {
			transform: scale(1);
		}
	}

	@keyframes ng-open-sun-breathe {
		from {
			transform: scale(1);
		}
		to {
			transform: scale(1.07);
		}
	}

	@keyframes ng-open-hill-in {
		from {
			transform: translateY(44px);
		}
		to {
			transform: translateY(0);
		}
	}

	@keyframes ng-open-logo {
		0% {
			opacity: 0;
			transform: scale(0.58) rotate(-10deg);
		}
		58% {
			opacity: 1;
			transform: scale(1.08) rotate(3deg);
		}
		100% {
			opacity: 1;
			transform: scale(1) rotate(0deg);
		}
	}

	@keyframes ng-open-word {
		from {
			opacity: 0;
			transform: translateY(16px) scale(0.94);
		}
		to {
			opacity: 1;
			transform: translateY(0) scale(1);
		}
	}

	@keyframes ng-open-tag {
		from {
			opacity: 0;
			transform: translateY(12px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	@keyframes ng-open-dot {
		0%,
		80%,
		100% {
			opacity: 0.25;
			transform: scale(0.8);
		}
		40% {
			opacity: 1;
			transform: scale(1);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.ng-opening-art,
		.ng-open-sun,
		.ng-open-hill,
		.ng-open-logo,
		.ng-open-word-a,
		.ng-open-word-b,
		.ng-open-word-c,
		.ng-opening-tag,
		.ng-open-dot {
			animation: none !important;
		}
		.ng-opening-art {
			opacity: 0.5;
		}
	}
</style>
