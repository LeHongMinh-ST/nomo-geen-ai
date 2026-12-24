<script lang="ts">
	import { onDestroy } from 'svelte';
	import AudioPlayer from '#lib/components/AudioPlayer.svelte';
	import BottomSheet from '#lib/components/BottomSheet.svelte';
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import TextField from '#lib/components/TextField.svelte';

	interface Props {
		open?: boolean;
		title?: string;
		contextLabel?: string;
		maxSeconds?: number;
		processing?: boolean;
		errorMessage?: string;
		asrLow?: boolean;
		offline?: boolean;
		disabled?: boolean;
		onRecorded?: (audio: Blob, durationSec: number) => void;
		onSubmitText?: (text: string) => void;
		onRetry?: () => void;
		oncancel?: () => void;
	}

	let {
		open = $bindable(false),
		title = 'Nói để ghi',
		contextLabel,
		maxSeconds = 30,
		processing = false,
		errorMessage,
		asrLow = false,
		offline = false,
		disabled = false,
		onRecorded,
		onSubmitText,
		onRetry,
		oncancel
	}: Props = $props();

	type Phase = 'idle' | 'requesting' | 'recording' | 'recorded' | 'denied' | 'error';
	let phase = $state<Phase>('idle');
	let seconds = $state(0);
	let localError = $state('');
	let fallbackText = $state('');
	let showText = $state(false);
	let sent = $state(false);
	let playbackUrl = $state('');
	let recorder: MediaRecorder | undefined;
	let stream: MediaStream | undefined;
	let timer: ReturnType<typeof setInterval> | undefined;
	let chunks: Blob[] = [];
	let pendingBlob = $state<Blob | undefined>(undefined);
	let stopRequested = false;
	let pointerStart = 0;
	let holding = false;
	let suppressClick = false;

	const displayError = $derived(errorMessage ?? localError);
	const timeLabel = $derived(
		`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
	);
	const waveformBars = Array.from({ length: 12 }, (_, index) => index);

	function vibrate() {
		const navigatorWithVibrate = typeof navigator === 'undefined'
			? undefined
			: (navigator as Navigator & { vibrate?: (pattern: number) => boolean });
		navigatorWithVibrate?.vibrate?.(12);
	}

	function clearTimer() {
		if (timer) {
			clearInterval(timer);
			timer = undefined;
		}
	}

	function clearPlayback() {
		if (playbackUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
			try {
				URL.revokeObjectURL(playbackUrl);
			} catch {
				// Playback URL is optional; recording can still be sent without preview.
			}
		}
		playbackUrl = '';
		pendingBlob = undefined;
		sent = false;
	}

	function stopStream() {
		if (stream) {
			for (const track of stream.getTracks()) track.stop();
		}
		stream = undefined;
	}

	function cleanupRecording() {
		clearTimer();
		if (recorder) {
			recorder.onstop = null;
			recorder.ondataavailable = null;
			if (recorder.state === 'recording') recorder.stop();
		}
		recorder = undefined;
		chunks = [];
		stopStream();
		clearPlayback();
		seconds = 0;
		phase = 'idle';
		stopRequested = false;
	}

	onDestroy(cleanupRecording);

	function resetSheet() {
		cleanupRecording();
		localError = '';
		showText = false;
		fallbackText = '';
	}

	function resetAndClose() {
		resetSheet();
		open = false;
	}

	async function startRecording() {
		if (disabled || processing) return;
		if (phase === 'requesting' || phase === 'recording') return;
		stopRequested = false;
		clearPlayback();
		localError = '';
		showText = false;
		if (
			typeof navigator === 'undefined' ||
			!navigator.mediaDevices?.getUserMedia ||
			typeof MediaRecorder === 'undefined'
		) {
			phase = 'error';
			localError = 'Thiết bị chưa hỗ trợ ghi âm. Bạn có thể dùng nút Gõ tay.';
			return;
		}
		phase = 'requesting';
		try {
			stream = await navigator.mediaDevices.getUserMedia({ audio: true });
			recorder = new MediaRecorder(stream);
			chunks = [];
			seconds = 0;
			recorder.ondataavailable = (event) => {
				if (event.data.size > 0) chunks.push(event.data);
			};
			recorder.onstop = () => {
				const blob = new Blob(chunks, { type: recorder?.mimeType || 'audio/webm' });
				pendingBlob = blob;
				if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
					try {
						playbackUrl = URL.createObjectURL(blob);
					} catch {
						playbackUrl = '';
					}
				}
				phase = 'recorded';
				stopStream();
			};
			recorder.start();
			phase = 'recording';
			vibrate();
			clearTimer();
			timer = setInterval(() => {
				seconds += 1;
				if (seconds >= maxSeconds) stopRecording();
			}, 1000);
			if (stopRequested) {
				stopRequested = false;
				stopRecording();
			}
		} catch (error) {
			stopStream();
			const name = error instanceof DOMException ? error.name : '';
			phase = name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'error';
			localError =
				phase === 'denied'
					? 'Chưa được cấp quyền mic. Bạn bật quyền mic trong cài đặt trình duyệt hoặc dùng Gõ tay.'
					: 'Không mở được mic. Bạn thử lại hoặc dùng nút Gõ tay.';
		}
	}

	function stopRecording() {
		if (phase !== 'recording' && phase !== 'requesting') return;
		clearTimer();
		vibrate();
		if (recorder && recorder.state === 'recording') recorder.stop();
	}

	function handlePointerDown(event: PointerEvent) {
		if (event.pointerType === 'mouse' && event.button !== 0) return;
		pointerStart = Date.now();
		holding = true;
		suppressClick = true;
		stopRequested = false;
		if (phase === 'idle' || phase === 'error' || phase === 'denied') void startRecording();
	}

	function handlePointerUp() {
		if (!holding) return;
		holding = false;
		if (Date.now() - pointerStart < 350) return;
		if (phase === 'recording') stopRecording();
		else if (phase === 'requesting') stopRequested = true;
	}

	function handleMicClick() {
		if (suppressClick) {
			suppressClick = false;
			return;
		}
		if (phase === 'recording') stopRecording();
		else if (phase === 'requesting') stopRequested = true;
		else void startRecording();
	}

	function sendRecording() {
		if (!pendingBlob || sent) return;
		sent = true;
		onRecorded?.(pendingBlob, seconds);
	}

	function retry() {
		onRetry?.();
		cleanupRecording();
		void startRecording();
	}

	function submitFallback() {
		const text = fallbackText.trim();
		if (!text) return;
		onSubmitText?.(text);
		resetAndClose();
	}

	$effect(() => {
		if (!open) resetSheet();
	});
</script>

<BottomSheet
	bind:open
	{title}
	description={contextLabel ? `Đang ghi cho: ${contextLabel}` : undefined}
>
	<div class="mt-2 flex flex-col gap-4">
		{#if offline}
			<InlineBanner
				tone="warn"
				title="Chưa có mạng"
				description="Bạn vẫn nói được; bản ghi sẽ chờ nhận diện giọng nói khi có mạng và chưa được lưu."
			/>
		{/if}

		{#if processing}
			<div class="flex flex-col items-center gap-2 rounded-block border border-line-soft bg-mint-50 p-4 text-center">
				<span class="flex size-14 items-center justify-center rounded-pill bg-white text-green-700 shadow-inset-ring">
					<Icon name="giong-noi" size={28} strokeWidth={1.75} />
				</span>
				<p class="m-0 text-15 font-medium text-ink">Đang xử lý bản ghi…</p>
				<p class="m-0 type-caption text-ink-2">Đang nhận diện giọng nói và phân tích câu nói.</p>
			</div>
		{:else if phase === 'recorded'}
			<div class="flex flex-col gap-3 rounded-block border border-line-soft bg-mint-50 p-4">
				<div class="flex items-center gap-2">
					<span class="flex size-11 shrink-0 items-center justify-center rounded-pill bg-white text-green-700 shadow-inset-ring">
						<Icon name="check" size={22} strokeWidth={2.2} />
					</span>
					<div class="flex min-w-0 flex-col">
						<p class="m-0 text-15 font-medium text-ink">
							{sent ? 'Đã gửi bản ghi' : 'Đã ghi xong'}
						</p>
						<p class="m-0 type-caption text-ink-2">Độ dài {timeLabel}. Nghe lại trước khi gửi.</p>
					</div>
				</div>
				{#if playbackUrl}
					<AudioPlayer src={playbackUrl} duration={seconds} compact label="Nghe lại bản ghi" />
				{/if}
				<Button variant="primary" size="l" full disabled={sent || !pendingBlob} onclick={sendRecording}>
					{sent ? 'Đang chờ xác nhận' : 'Gửi'}
				</Button>
				<div class="grid grid-cols-2 gap-2">
					<Button variant="tonal-green" size="m" full disabled={sent} onclick={startRecording}>Ghi lại</Button>
					<Button variant="tonal-green" size="m" full onclick={resetAndClose}>Hủy</Button>
				</div>
			</div>
		{:else if displayError || phase === 'denied' || phase === 'error'}
			<InlineBanner
				tone="danger"
				title="Chưa ghi được"
				description={displayError || 'Không thể ghi âm lúc này.'}
			/>
			<Button variant="primary" size="l" full onclick={startRecording}>Thử lại</Button>
		{:else if asrLow}
			<InlineBanner
				tone="warn"
				title="Mình chưa nghe rõ"
				description="Bạn thử nói lại ngắn hơn hoặc chọn chip/gõ tay giúp mình nhé."
			/>
		{:else if phase === 'recording'}
			<div
				class="flex flex-col items-center gap-3 rounded-block border border-line-soft bg-mint-50 p-4 text-center"
				role="status"
				aria-live="polite"
				aria-label="Đang ghi âm"
			>
				<span class="relative flex size-20 items-center justify-center rounded-pill bg-gradient-avatar text-white">
					<span class="absolute inset-0 rounded-pill animate-pulse-ring bg-green-action/40" aria-hidden="true"></span>
					<Icon name="mic" size={32} strokeWidth={1.75} />
				</span>
				<div class="flex h-8 items-end gap-1" aria-hidden="true">
					{#each waveformBars as bar (bar)}
						<span
							class="animate-voice-wave w-1.5 rounded-pill bg-green-action"
							style={`height: ${12 + ((bar * 7) % 20)}px; animation-delay: ${bar * 70}ms`}
						></span>
					{/each}
				</div>
				<p class="m-0 text-18 font-semibold tabular-nums text-green-700">Đang nghe… {timeLabel}</p>
				<p class="m-0 type-caption text-ink-2">Tối đa {maxSeconds} giây · Bấm Dừng để nghe lại trước khi gửi</p>
				<div class="flex gap-2">
					<Button variant="primary" size="l" onclick={stopRecording}>Dừng ghi âm</Button>
					<Button variant="tonal-green" size="l" onclick={resetAndClose}>Hủy</Button>
				</div>
			</div>
		{:else if phase === 'requesting'}
			<div class="rounded-block border border-line-soft bg-mint-50 p-4 text-center type-body text-ink-2">
				Đang mở mic…
			</div>
		{:else}
			<div class="flex flex-col items-center gap-3 rounded-block border border-line-soft bg-mint-50 p-4 text-center">
				<button
					type="button"
					disabled={disabled || processing}
					aria-label="Bắt đầu ghi âm"
					class="flex size-[84px] items-center justify-center rounded-pill bg-gradient-avatar text-white shadow-cta-ai active:scale-[0.98] disabled:opacity-50"
					onpointerdown={handlePointerDown}
					onpointerup={handlePointerUp}
					onpointercancel={handlePointerUp}
					onpointerleave={handlePointerUp}
					onclick={handleMicClick}
				>
					<Icon name="mic" size={34} strokeWidth={1.75} />
				</button>
				<p class="m-0 text-15 font-medium text-ink">Giữ để nói hoặc bấm để bắt đầu</p>
				<p class="m-0 type-caption text-ink-2">Tối đa {maxSeconds} giây · Không tự lưu khi chưa xác nhận</p>
			</div>
		{/if}

		{#if asrLow && !processing && phase !== 'recording'}
			<Button variant="primary" size="l" full onclick={retry}>Nói lại</Button>
		{/if}
		{#if !processing && phase !== 'recording' && phase !== 'requesting'}
			<Button variant="tonal-green" size="m" full onclick={() => (showText = !showText)}>
				{showText ? 'Ẩn bàn phím' : 'Gõ tay'}
			</Button>
		{/if}
		{#if showText}
			<div class="flex flex-col gap-2">
				<TextField
					label="Nhập nội dung"
					placeholder="Ví dụ: Hôm nay tôi trồng 1 luống rau cải"
					bind:value={fallbackText}
				/>
				<Button variant="primary" size="l" full disabled={!fallbackText.trim()} onclick={submitFallback}>
					Gửi nội dung
				</Button>
			</div>
		{/if}
		<Button variant="tonal-green" size="dialog" full onclick={() => { resetAndClose(); oncancel?.(); }}>
			Đóng
		</Button>
	</div>
</BottomSheet>
