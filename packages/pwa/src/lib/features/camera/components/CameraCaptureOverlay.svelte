<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import { cn } from '#lib/utils/cn';
	import { cameraCopy } from '../constants';
	import type { CameraMode, CameraPermission, DiagnosisPlantPart } from '../types';

	interface Props {
		mode?: CameraMode;
		permission?: CameraPermission;
		errorMessage?: string;
		stream?: MediaStream | null;
		previewUrl?: string;
		previewAlt?: string;
		flash?: boolean;
		plantPart?: DiagnosisPlantPart;
		detectedRegions?: number;
		busy?: boolean;
		disabled?: boolean;
		onCapture?: () => void;
		onGallery?: () => void;
		onToggleFlash?: (next: boolean) => void;
		onRequestPermission?: () => void;
		onRetry?: () => void;
		onClose?: () => void;
		onPlantPartChange?: (part: DiagnosisPlantPart) => void;
		class?: string;
	}

	let {
		mode = 'diagnosis',
		permission = 'ready',
		errorMessage,
		stream = null,
		previewUrl,
		previewAlt,
		flash = $bindable(false),
		plantPart = $bindable<DiagnosisPlantPart>('leaf'),
		detectedRegions = 0,
		busy = false,
		disabled = false,
		onCapture,
		onGallery,
		onToggleFlash,
		onRequestPermission,
		onRetry,
		onClose,
		onPlantPartChange,
		class: className = ''
	}: Props = $props();

	let videoElement = $state<HTMLVideoElement | undefined>();

	const isReady = $derived(permission === 'ready');
	const controlsDisabled = $derived(disabled || busy);
	const captureDisabled = $derived(controlsDisabled || !isReady);
	const title = $derived(
		mode === 'label' ? cameraCopy.camera.labelTitle : cameraCopy.camera.diagnosisTitle
	);
	const hint = $derived(
		mode === 'label' ? cameraCopy.camera.labelHint : cameraCopy.camera.diagnosisHint
	);
	const plantParts = $derived<DiagnosisPlantPart[]>(['leaf', 'stem', 'fruit']);
	const regionCount = $derived(Math.max(0, Math.min(3, detectedRegions)));
	const regionStatus = $derived(
		regionCount >= 3
			? cameraCopy.camera.regionAllDetected
			: cameraCopy.camera.regionCount(regionCount)
	);

	$effect(() => {
		const video = videoElement;
		if (!video) return;
		video.srcObject = stream ?? null;
		return () => {
			video.srcObject = null;
		};
	});

	function toggleFlash() {
		if (controlsDisabled || !isReady) return;
		flash = !flash;
		onToggleFlash?.(flash);
	}

	function selectPart(next: DiagnosisPlantPart) {
		if (controlsDisabled) return;
		plantPart = next;
		onPlantPartChange?.(next);
	}
</script>

<section
	aria-label={title}
	class={cn(
		'relative flex min-h-[420px] flex-col overflow-hidden rounded-card border border-white/10 bg-black text-white',
		className
	)}
>
	<!-- Camera viewfinder -->
	<div class="relative min-h-[300px] flex-1 overflow-hidden bg-gradient-camera">
		{#if stream}
			<video
				bind:this={videoElement}
				class="absolute inset-0 size-full object-cover"
				autoplay
				muted
				playsinline
			></video>
		{:else if previewUrl}
			<img
				src={previewUrl}
				alt={previewAlt ?? cameraCopy.camera.previewAlt}
				class="absolute inset-0 size-full object-cover"
			/>
		{:else}
			<div
				class="absolute inset-0 flex items-center justify-center bg-gradient-camera"
				aria-hidden="true"
			>
				<Icon name="camera" size={44} strokeWidth={1.25} class="text-white/35" />
			</div>
		{/if}

		<div
			class="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/65"
			aria-hidden="true"
		></div>

		<!-- Top bar: close + flash -->
		<div class="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
			{#if onClose}
				<button
					type="button"
					aria-label={cameraCopy.common.close}
					disabled={disabled}
					class="flex size-11 shrink-0 items-center justify-center rounded-pill bg-black/35 text-white disabled:cursor-not-allowed disabled:opacity-50"
					onclick={onClose}
				>
					<Icon name="x" size={20} strokeWidth={2} />
				</button>
			{:else}
				<span class="size-11" aria-hidden="true"></span>
			{/if}

			<div class="flex min-w-0 flex-col items-end gap-1">
				<button
					type="button"
					aria-pressed={flash}
					aria-label={flash ? cameraCopy.camera.flashOn : cameraCopy.camera.flashOff}
					disabled={controlsDisabled || !isReady}
					class={cn(
						'flex min-h-11 min-w-11 items-center gap-1.5 rounded-pill border px-3 text-13 font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
						flash
							? 'border-white bg-white text-ink'
							: 'border-white/40 bg-black/35 text-white'
					)}
					onclick={toggleFlash}
				>
					<Icon name="flash" size={17} strokeWidth={1.9} />
					<span>{cameraCopy.camera.flashLabel}</span>
				</button>
				<p class="m-0 max-w-[230px] text-right text-13 leading-[18px] text-white/90">{hint}</p>
			</div>
		</div>

		<!-- Guide frame -->
		<div class="pointer-events-none absolute inset-x-5 top-20 bottom-20">
			<div class="relative size-full rounded-card border-2 border-dashed border-white/75">
				{#if mode === 'diagnosis'}
					{@const partLabels = cameraCopy.camera.parts}
					<span
						class="absolute top-2 left-2 rounded-pill bg-black/45 px-2.5 py-1 text-12 font-medium text-white"
					>
						{partLabels.leaf}
					</span>
					<span
						class="absolute top-2 right-2 rounded-pill bg-black/45 px-2.5 py-1 text-12 font-medium text-white"
					>
						{partLabels.stem}
					</span>
					<span
						class="absolute bottom-2 left-2 rounded-pill bg-black/45 px-2.5 py-1 text-12 font-medium text-white"
					>
						{partLabels.fruit}
					</span>
				{:else}
					<div class="flex size-full flex-col justify-between gap-2 p-2.5">
						{#each cameraCopy.camera.regionLabels as label, index (label)}
							<div
								class={cn(
									'flex items-center justify-between gap-2 rounded-block border px-3 py-2 text-13 font-medium',
									index < regionCount
										? 'border-green-action bg-mint-50/95 text-green-700'
										: 'border-white/60 bg-black/35 text-white'
								)}
							>
								<span>{label}</span>
								{#if index < regionCount}
									<Icon name="check" size={15} strokeWidth={2.5} class="shrink-0" />
								{/if}
							</div>
						{/each}
					</div>
				{/if}
			</div>
		</div>

		<!-- Mode label / status -->
		<div class="absolute inset-x-0 top-16 flex justify-center px-4">
			<span class="rounded-pill bg-black/40 px-3 py-1 text-13 font-medium text-white backdrop-blur-sm">
				{title}
			</span>
		</div>

		{#if mode === 'label'}
			<p
				class="absolute inset-x-0 bottom-3 m-0 text-center text-13 font-medium text-white"
				role="status"
				aria-live="polite"
			>
				{regionStatus}
			</p>
		{/if}
	</div>

	<!-- Camera permission / state messages -->
	{#if permission === 'denied'}
		<div class="p-3">
			<InlineBanner
				tone="danger"
				title={cameraCopy.camera.deniedTitle}
				description={cameraCopy.camera.deniedDetail}
				actionLabel={onRetry ? cameraCopy.common.retry : undefined}
				onAction={onRetry}
			/>
		</div>
	{:else if permission === 'error'}
		<div class="p-3">
			<InlineBanner
				tone="danger"
				title={cameraCopy.camera.errorTitle}
				description={errorMessage ?? cameraCopy.camera.errorDetail}
				actionLabel={onRetry ? cameraCopy.common.retry : undefined}
				onAction={onRetry}
			/>
		</div>
	{:else if permission === 'idle'}
		<div class="p-3">
			<InlineBanner
				tone="info"
				title={cameraCopy.camera.permissionIdleTitle}
				description={cameraCopy.camera.permissionIdleDetail}
				actionLabel={onRequestPermission ? cameraCopy.camera.requestCamera : undefined}
				onAction={onRequestPermission}
			/>
		</div>
	{:else if permission === 'requesting'}
		<div class="flex items-center gap-2.5 bg-black/80 px-4 py-3" role="status">
			<svg class="size-5 shrink-0 animate-spin text-green-leaf" viewBox="0 0 24 24" fill="none" aria-hidden="true">
				<path
					d="M21 12a9 9 0 1 1-6.22-8.56"
					stroke="currentColor"
					stroke-width="2.5"
					stroke-linecap="round"
				/>
			</svg>
			<div class="flex min-w-0 flex-col">
				<span class="text-15 font-medium text-white">{cameraCopy.camera.requestingTitle}</span>
				<span class="text-13 text-white/80">{cameraCopy.camera.requestingDetail}</span>
			</div>
		</div>
	{/if}

	{#if mode === 'diagnosis'}
		<div class="flex flex-wrap gap-2 bg-black/85 px-3 pt-3">
			{#each plantParts as part (part)}
				<button
					type="button"
					aria-pressed={plantPart === part}
					disabled={controlsDisabled}
					class={cn(
						'min-h-11 rounded-pill border px-4 text-15 font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
						plantPart === part
							? 'border-white bg-white text-ink'
							: 'border-white/35 bg-black/35 text-white'
					)}
					onclick={() => selectPart(part)}
				>
					{cameraCopy.camera.parts[part]}
				</button>
			{/each}
		</div>
	{/if}

	<!-- Bottom controls: gallery + 84px capture button -->
	<div class="flex items-center justify-between gap-4 bg-black/85 px-6 py-4">
		<button
			type="button"
			aria-label={cameraCopy.camera.galleryAria}
			disabled={disabled}
			class="flex size-[64px] shrink-0 flex-col items-center justify-center gap-1 rounded-thumb-lg border-2 border-white/80 bg-black/35 text-white disabled:cursor-not-allowed disabled:opacity-50"
			onclick={onGallery}
		>
			<Icon name="gallery" size={22} strokeWidth={1.75} />
			<span class="text-12 leading-none">{cameraCopy.camera.gallery}</span>
		</button>

		<button
			type="button"
			aria-label={cameraCopy.camera.captureAria}
			aria-busy={busy || undefined}
			disabled={captureDisabled}
			class="flex size-[84px] shrink-0 items-center justify-center rounded-pill border-[5px] border-white bg-white/25 transition-transform active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
			onclick={onCapture}
		>
			<span class="size-16 rounded-pill bg-white" aria-hidden="true"></span>
		</button>

		<span class="w-[64px] shrink-0 text-center text-12 leading-tight text-white/80">
			{#if busy}
				{cameraCopy.camera.busyCapture}
			{/if}
		</span>
	</div>
</section>
