<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { StatusEdge } from '#lib/components';
	import {
		captureFrameFromStream,
		diagnosisCopy,
		imageValidationMessage,
		pickImageFile,
		validateDiagnosisImage,
	} from '#lib/features/diagnosis';
	import { getScanField, parseScanField, type ScanField, setScanField } from '#lib/features/home';
	import { goBack } from '#lib/kernel/navigation/app-navigation';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { stageCapturedPhoto } from '../photo-handoff';

	const tabs: Array<{ id: ScanField; label: string }> = [
		{ id: 'crop', label: 'Trồng trọt' },
		{ id: 'livestock', label: 'Chăn nuôi' },
		{ id: 'aquaculture', label: 'Thuỷ sản' },
	];

	const previews: Record<ScanField, { image: string; hint: string; ariaLabel: string }> = {
		crop: {
			image: '/mock-photos/leaf.jpg',
			hint: 'Chụp cả mặt trên và mặt dưới lá, tránh ngược sáng',
			ariaLabel: 'Khung camera đang nhìn vào lá cây',
		},
		livestock: {
			image: '/mock-photos/chicken.jpg',
			hint: 'Chụp toàn thân con vật, tránh ngược sáng',
			ariaLabel: 'Khung camera đang nhìn vào đàn gà',
		},
		aquaculture: {
			image: '/mock-photos/fish.jpg',
			hint: 'Chụp rõ con cá, tránh loá mặt nước',
			ariaLabel: 'Khung camera đang nhìn xuống Ao cá',
		},
	};

	const segments = page.url.pathname.split('/').filter(Boolean);
	const requested =
		parseScanField(page.url.searchParams.get('field')) ??
		parseScanField(page.url.searchParams.get('scan')) ??
		(segments[0] === 'capture' && segments[1] ? parseScanField(segments[1]) : undefined);
	let active = $state<ScanField>(requested ?? getScanField());
	let flashKey = $state(0);
	let videoElement = $state<HTMLVideoElement | null>(null);
	let stream = $state<MediaStream | null>(null);
	let cameraMessage = $state('Đang mở camera…');
	let cameraOpening = $state(false);
	let capturing = $state(false);
	let disposed = false;
	let cameraRequest = 0;
	const preview = $derived(previews[active]);

	function selectField(field: ScanField): void {
		active = field;
		setScanField(field);
	}

	function triggerFlash(): void {
		flashKey += 1;
	}

	function stopCamera(): void {
		const media = stream;
		stream = null;
		for (const track of media?.getTracks() ?? []) track.stop();
	}

	function mediaErrorName(error: unknown): string {
		if (!error || typeof error !== 'object' || !('name' in error)) return '';
		return typeof error.name === 'string' ? error.name : '';
	}

	function playPreview(): void {
		const element = videoElement;
		if (!element) return;
		try {
			const result = element.play?.();
			if (result && typeof result.catch === 'function') void result.catch(() => undefined);
		} catch {
			// The video can still start via autoplay after metadata is ready.
		}
	}

	async function requestUserMedia(): Promise<MediaStream> {
		const mediaDevices = navigator.mediaDevices;
		try {
			return await mediaDevices.getUserMedia({
				video: { facingMode: { ideal: 'environment' } },
				audio: false,
			});
		} catch (error) {
			const name = mediaErrorName(error);
			if (name !== 'OverconstrainedError' && name !== 'TypeError') throw error;
			return mediaDevices.getUserMedia({ video: true, audio: false });
		}
	}

	function watchTrackEnd(media: MediaStream): void {
		for (const track of media.getVideoTracks?.() ?? []) {
			track.addEventListener(
				'ended',
				() => {
					if (disposed || stream !== media) return;
					stopCamera();
					cameraMessage = diagnosisCopy.camera.unavailable;
				},
				{ once: true },
			);
		}
	}

	async function openCamera(): Promise<void> {
		if (disposed || cameraOpening) return;
		if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
			cameraMessage = diagnosisCopy.camera.unavailable;
			return;
		}
		const requestId = ++cameraRequest;
		cameraOpening = true;
		cameraMessage = 'Đang mở camera…';
		try {
			const media = await requestUserMedia();
			if (disposed || requestId !== cameraRequest) {
				for (const track of media.getTracks()) track.stop();
				return;
			}
			stopCamera();
			stream = media;
			watchTrackEnd(media);
			cameraMessage = '';
		} catch (error) {
			if (disposed || requestId !== cameraRequest) return;
			const name = mediaErrorName(error);
			cameraMessage =
				name === 'NotAllowedError' || name === 'SecurityError'
					? diagnosisCopy.camera.denied
					: diagnosisCopy.camera.unavailable;
		} finally {
			if (!disposed && requestId === cameraRequest) cameraOpening = false;
		}
	}

	function photoDestination(): string {
		return `/voice?capture=1&field=${active}`;
	}

	function fallbackToAssistant(): void {
		stopCamera();
		void goto(photoDestination());
	}

	async function choosePhotoFromLibrary(): Promise<void> {
		if (capturing) return;
		capturing = true;
		try {
			const file = await pickImageFile();
			if (!file) return;
			const validation = await validateDiagnosisImage(file);
			if (validation) {
				cameraMessage = imageValidationMessage(validation);
				return;
			}
			const filename = file.name || diagnosisCopy.camera.photoFilename;
			stageCapturedPhoto({ file, filename });
			stopCamera();
			await goto(photoDestination());
		} catch {
			cameraMessage = diagnosisCopy.camera.captureFailed;
		} finally {
			capturing = false;
		}
	}

	async function captureAndAnalyze(): Promise<void> {
		if (capturing) return;
		const media = stream;
		if (!media) {
			fallbackToAssistant();
			return;
		}
		capturing = true;
		try {
			const blob = await captureFrameFromStream(media);
			if (!blob || blob.size === 0 || (await validateDiagnosisImage(blob))) {
				cameraMessage = diagnosisCopy.camera.captureFailed;
				return;
			}
			const filename = diagnosisCopy.camera.photoFilename;
			const file = new File([blob], filename, { type: blob.type || 'image/jpeg' });
			stageCapturedPhoto({ file, filename });
			stopCamera();
			await goto(photoDestination());
		} catch {
			cameraMessage = diagnosisCopy.camera.captureFailed;
		} finally {
			capturing = false;
		}
	}

	$effect(() => {
		const element = videoElement;
		const media = stream;
		if (!element) return;
		element.srcObject = media;
		if (media) playPreview();
		return () => {
			element.srcObject = null;
		};
	});

	onMount(() => {
		let cancelled = false;
		let permissionStatus: PermissionStatus | null = null;
		const retryWhenAllowed = () => {
			if (!cancelled && !disposed && !stream && !cameraOpening) void openCamera();
		};
		const onPermissionChange = () => {
			if (permissionStatus?.state === 'granted') retryWhenAllowed();
		};
		const onVisibilityChange = () => {
			if (document.visibilityState === 'visible') retryWhenAllowed();
		};
		document.addEventListener('visibilitychange', onVisibilityChange);
		if (navigator.permissions?.query) {
			void navigator.permissions
				.query({ name: 'camera' as PermissionName })
				.then((status) => {
					if (cancelled) return;
					permissionStatus = status;
					status.addEventListener?.('change', onPermissionChange);
					onPermissionChange();
				})
				.catch(() => undefined);
		}
		void openCamera();
		return () => {
			cancelled = true;
			document.removeEventListener('visibilitychange', onVisibilityChange);
			permissionStatus?.removeEventListener?.('change', onPermissionChange);
		};
	});

	onDestroy(() => {
		disposed = true;
		cameraRequest += 1;
		stopCamera();
	});
</script>

<svelte:head>
	<title>NomoGreen AI - Chụp ảnh quét</title>
</svelte:head>

<div class="ng-frame capture-frame" style="background:#1C2A20;color:#10261A;">
	<StatusEdge color="#1C2A20" />
	{#if stream}
		<video
			bind:this={videoElement}
			autoplay
			muted
			playsinline
			onloadedmetadata={playPreview}
			oncanplay={playPreview}
			aria-label={preview.ariaLabel}
			style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;"
		></video>
	{:else}
		<img
			src={preview.image}
			alt={preview.ariaLabel}
			style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;"
		/>
	{/if}

	<div
		style="position:absolute;inset:0;background:linear-gradient(180deg, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0) 26%, rgba(0,0,0,0) 62%, rgba(0,0,0,0.6) 100%);"
	></div>

	<div class="capture-shell">
		<header style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex:0 0 auto;">
			<button
				type="button"
				class="ng-btn"
				aria-label="Quay lại"
				onclick={() => goBack('/home')}
				style="width:44px;height:44px;border-radius:999px;background:rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;flex:0 0 auto;"
			>
				<svg
					aria-hidden="true"
					width="22"
					height="22"
					viewBox="0 0 24 24"
					fill="none"
					stroke="#FFFFFF"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<path d="M18 6 6 18 M6 6l12 12"></path>
				</svg>
			</button>
			<h1
				style="flex:1;margin:0;color:#FFFFFF;font-size:18px;line-height:26px;font-weight:600;text-align:center;pointer-events:none;"
			>
				Quét sâu bệnh
			</h1>
			<button
				type="button"
				class="ng-btn"
				aria-label="Bật đèn flash"
				onclick={triggerFlash}
				style="width:44px;height:44px;border-radius:999px;background:rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;flex:0 0 auto;"
			>
				<svg
					aria-hidden="true"
					width="20"
					height="20"
					viewBox="0 0 24 24"
					fill="none"
					stroke="#FFFFFF"
					stroke-width="1.9"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<path d="M13 2 4 14h7l-1 8 9-12h-7z"></path>
				</svg>
			</button>
		</header>

		<div
			style="margin-top:12px;padding:4px;border-radius:999px;background:rgba(0,0,0,0.35);display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;flex:0 0 auto;box-sizing:border-box;"
		>
			{#each tabs as tab (tab.id)}
				{@const selected = active === tab.id}
				<button
					type="button"
					role="tab"
					aria-selected={selected}
					class="ng-btn"
					onclick={() => selectField(tab.id)}
					style="height:38px;border-radius:999px;font-size:15px;display:flex;align-items:center;justify-content:center;text-align:center;{selected
						? 'background:#FFFFFF;color:#1B7A34;font-weight:600;'
						: 'color:#FFFFFF;font-weight:400;'}"
				>
					{tab.label}
				</button>
			{/each}
		</div>

		<div class="capture-stage">
			{#if cameraMessage}
				<p
					role="status"
					aria-live="polite"
					style="margin:0;text-align:center;font-size:12px;line-height:16px;color:rgb(255,226,168);text-shadow:rgba(0,0,0,0.85) 0 1px 4px;"
				>
					{cameraMessage}
				</p>
			{/if}

			{#if !stream && !cameraOpening}
				<button
					type="button"
					class="ng-btn"
					onclick={() => void openCamera()}
					style="height:36px;padding:0 16px;border-radius:18px;background:rgba(0,0,0,0.4);color:#FFFFFF;font-size:13px;font-weight:600;white-space:nowrap;flex:0 0 auto;"
				>
					Bật camera
				</button>
			{/if}

			<div class="capture-frame-guide" aria-hidden="true">
				<svg
					aria-hidden="true"
					width="300"
					height="320"
					viewBox="0 0 300 320"
					style="width:100%;height:100%;"
				>
					<g fill="none" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round">
						<path d="M3 44 V20 a17 17 0 0 1 17 -17 H44"></path>
						<path d="M256 3 H280 a17 17 0 0 1 17 17 V44"></path>
						<path d="M3 276 V300 a17 17 0 0 0 17 17 H44"></path>
						<path d="M256 317 H280 a17 17 0 0 0 17 -17 V276"></path>
					</g>
				</svg>
			</div>

			<p
				style="margin:0;max-width:320px;padding:10px 14px;border-radius:16px;background:rgba(0,0,0,0.4);color:#FFFFFF;font-size:15px;line-height:21px;text-align:center;box-sizing:border-box;"
			>
				{preview.hint}
			</p>
		</div>

		<div
			style="flex:0 0 auto;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-items:center;justify-items:center;padding-top:8px;"
		>
			<button
				type="button"
				class="ng-btn"
				aria-label="Tải ảnh từ thư viện máy lên"
				onclick={() => void choosePhotoFromLibrary()}
				style="display:flex;flex-direction:column;align-items:center;gap:6px;color:#FFFFFF;font-size:13px;line-height:19px;"
			>
				<img
					src="/mock-photos/chicken.jpg"
					alt=""
					style="width:50px;height:50px;border-radius:14px;object-fit:cover;border:2px solid #FFFFFF;display:block;"
				/>
				Ảnh có sẵn
			</button>
			<button
				type="button"
				class="ng-btn"
				aria-label="Chụp ảnh"
				aria-busy={capturing}
				onclick={() => void captureAndAnalyze()}
				style="width:80px;height:80px;border-radius:999px;background:#FFFFFF;box-shadow:0 0 0 6px rgba(255,255,255,0.35);display:flex;align-items:center;justify-content:center;"
			>
				<span
					style="width:64px;height:64px;border-radius:999px;background:#1E8B3C;display:block;"
				></span>
			</button>
			<button
				type="button"
				class="ng-btn"
				aria-label="Lịch sử"
				onclick={() => void goto('/history')}
				style="display:flex;flex-direction:column;align-items:center;gap:6px;color:#FFFFFF;font-size:13px;line-height:19px;"
			>
				<span
					style="width:50px;height:50px;border-radius:999px;background:rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;"
				>
					<svg
						aria-hidden="true"
						width="22"
						height="22"
						viewBox="0 0 24 24"
						fill="none"
						stroke="#FFFFFF"
						stroke-width="1.9"
						stroke-linecap="round"
						stroke-linejoin="round"
					>
						<path d="M3 12a9 9 0 1 0 3-6.7L3 8 M3 3v5h5 M12 7v5l3 2"></path>
					</svg>
				</span>
				Lịch sử
			</button>
		</div>
	</div>

	{#if flashKey > 0}
		{#key flashKey}
			<div
				class="ng-flash"
				style="position:absolute;inset:0;z-index:10;background:rgb(255,255,255);"
			></div>
		{/key}
	{/if}
</div>

<style>
	.capture-frame {
		height: 100dvh;
		min-height: 0;
		max-height: none;
	}

	.capture-shell {
		position: relative;
		z-index: 2;
		display: flex;
		flex-direction: column;
		height: 100%;
		box-sizing: border-box;
		padding: max(clamp(16px, 5dvh, 48px), env(safe-area-inset-top, 0px)) 16px
			max(20px, calc(env(safe-area-inset-bottom, 0px) + 12px));
	}

	.capture-stage {
		display: flex;
		flex: 1;
		min-height: 0;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 12px;
		padding: 12px 0;
		box-sizing: border-box;
		overflow: hidden;
	}

	.capture-frame-guide {
		height: min(300px, 36dvh, 78vw);
		aspect-ratio: 300 / 320;
		max-width: 100%;
		flex-shrink: 1;
		pointer-events: none;
	}

	@media (max-height: 600px) {
		.capture-shell {
			padding-top: max(clamp(12px, 3.2dvh, 24px), env(safe-area-inset-top, 0px));
			padding-bottom: max(12px, env(safe-area-inset-bottom, 0px));
		}

		.capture-stage {
			gap: 8px;
			padding: 8px 0;
		}

		.capture-frame-guide {
			height: min(260px, 30dvh, 72vw);
		}
	}
</style>
