<script lang="ts">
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
		SPLASH_ADVANCE_MS,
		splashCopy,
	} from '../constants';
	import OnboardingDots from './onboarding-dots.svelte';
	import SplashScenery from './splash-scenery.svelte';

	let step = $state<OnboardingStep>('splash');

	const illustrations: Record<
		OnboardingSlideId,
		{ src: string; alt: string; panel: string }
	> = {
		ai: {
			src: aiScan,
			alt: 'Bàn tay cầm điện thoại chụp lá cây, chậu cây bên cạnh và thẻ trả lời AI',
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

	const slideIndex = $derived(
		step === 'splash' ? 0 : onboardingSlides.findIndex((slide) => slide.id === step),
	);
	const slide = $derived(step === 'splash' ? undefined : onboardingSlides[slideIndex]);
	const illustration = $derived(slide ? illustrations[slide.id] : undefined);
	const progressDots = $derived(step === 'splash' ? 0 : slideIndex);

	// Splash tự chuyển sang giới thiệu; chạm cụm chấm để đi tiếp ngay.
	$effect(() => {
		if (step !== 'splash') return;
		const timer = window.setTimeout(() => {
			step = 'ai';
		}, SPLASH_ADVANCE_MS);
		return () => window.clearTimeout(timer);
	});

	function goToLogin(): void {
		void goto(resolve(onboardingRoutes.login));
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
		content="NomoGreen AI — trợ lý AI cho vườn, chuồng, ao và sức khỏe gia đình."
	/>
</svelte:head>

{#if step === 'splash'}
	<div class="app-frame relative flex min-h-dvh flex-col items-center overflow-hidden bg-gradient-splash">
		<div
			class="relative z-10 flex flex-col items-center px-6 text-center"
			style="padding-top: clamp(170px, calc(29.6dvh + env(safe-area-inset-top, 0px)), 270px)"
		>
			<div
				class="flex size-[104px] items-center justify-center rounded-[30px] bg-white shadow-splash"
			>
				<svg
					width="64"
					height="64"
					viewBox="0 0 64 64"
					fill="none"
					aria-hidden="true"
					focusable="false"
				>
					<path
						d="M15 36C15 20 27 10 51 10c-1 23-10 36-27 36-5 0-8-3-9-10z"
						fill="#1E8B3C"
					/>
					<path
						d="M18 45C26 32 36 23 47 16"
						stroke="#FFFFFF"
						stroke-width="2.6"
						stroke-linecap="round"
					/>
				</svg>
			</div>
			<img
				src={asset('logo-nomogreen.webp')}
				alt={splashCopy.logoAlt}
				width="267"
				height="48"
				class="mt-5 block h-auto w-[267px] max-w-full"
			/>
			<p class="m-0 mt-4 text-17 leading-[25px] font-normal text-ink-3">
				{#each splashCopy.taglineLines as line, index (line)}
					{#if index > 0}{' '}{/if}<span class="block">{line}</span>
				{/each}
			</p>
		</div>

		<SplashScenery class="pointer-events-none absolute inset-x-0 bottom-0 z-0 h-[126px] w-full" />

		<button
			type="button"
			aria-label={splashCopy.continueLabel}
			onclick={() => (step = 'ai')}
			class="safe-bottom-dots absolute left-1/2 z-20 flex min-h-11 min-w-11 -translate-x-1/2 items-center justify-center rounded-pill px-4 py-3 transition-transform duration-150 active:scale-95"
		>
			<OnboardingDots active={0} count={ONBOARDING_SLIDE_COUNT} />
		</button>
	</div>
{:else if slide && illustration}
	<div class="app-frame flex min-h-dvh flex-col overflow-x-hidden bg-white">
		<section
			class="relative h-[61.5dvh] max-h-[560px] min-h-[420px] shrink-0 overflow-hidden rounded-b-[28px]"
			style:background-image={illustration.panel}
		>
			<div
				class="safe-top-onboarding absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-3 px-5"
			>
				<img
					src={asset('logo-nomogreen.webp')}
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

			<div
				class="pointer-events-none absolute inset-x-0 bottom-2 z-0 flex justify-center px-3"
			>
				<img
					src={illustration.src}
					alt={illustration.alt}
					width="800"
					height="800"
					class="block h-auto w-full max-w-[366px]"
				/>
			</div>
		</section>

		<div class="safe-pb-onboarding flex flex-1 flex-col items-center px-5 pt-5">
			<div role="img" aria-label={onboardingCopy.progressLabel(slideIndex + 1)}>
				<OnboardingDots active={progressDots} count={ONBOARDING_SLIDE_COUNT} />
			</div>
			<h1 class="type-screen-title m-0 mt-4 max-w-[330px] text-center text-ink">
				{slide.title}
			</h1>
			<p class="type-body m-0 mt-3 max-w-[330px] text-center text-ink-2">{slide.body}</p>
			<div class="mt-auto w-full pt-6">
				<Button variant="primary" size="l" full onclick={advance}>{slide.cta}</Button>
			</div>
		</div>
	</div>
{/if}
