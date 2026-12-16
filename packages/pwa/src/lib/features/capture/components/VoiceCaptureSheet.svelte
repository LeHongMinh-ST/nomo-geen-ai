<script lang="ts">
	import { onDestroy } from 'svelte';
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
	let recorder: MediaRecorder | undefined;
	let stream: MediaStream | undefined;
	let timer: ReturnType<typeof setInterval> | undefined;
	let chunks: Blob[] = [];

	const displayError = $derived(errorMessage ?? localError);
	const timeLabel = $derived(
		`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
	);

	function clearTimer() {
		if (timer) {
			clearInterval(timer);
			timer = undefined;
		}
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
		seconds = 0;
		phase = 'idle';
	}

	onDestroy(cleanupRecording);

	function resetAndClose() {
		cleanupRecording();
		localError = '';
		showText = false;
		fallbackText = '';
		open = false;
	}

	async function startRecording() {
		if (disabled || processing) return;
		localError = '';
		showText = false;
		if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
			phase = 'error';
			localError = 'Thiết bị chưa hỗ trợ ghi âm. Cô có thể dùng nút Gõ tay.';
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
				const duration = seconds;
				const blob = new Blob(chunks, { type: recorder?.mimeType || 'audio/webm' });
				phase = 'recorded';
				stopStream();
				onRecorded?.(blob, duration);
			};
			recorder.start();
			phase = 'recording';
			clearTimer();
			timer = setInterval(() => {
				seconds += 1;
				if (seconds >= maxSeconds) stopRecording();
			}, 1000);
		} catch (error) {
			stopStream();
			const name = error instanceof DOMException ? error.name : '';
			phase = name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'error';
			localError =
				phase === 'denied'
					? 'Chưa được cấp quyền mic. Cô bật quyền mic trong cài đặt trình duyệt hoặc dùng Gõ tay.'
					: 'Không mở được mic. Cô thử lại hoặc dùng nút Gõ tay.';
		}
	}

	function stopRecording() {
		clearTimer();
		if (recorder && recorder.state === 'recording') recorder.stop();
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
		if (!open) cleanupRecording();
	});
</script>

<BottomSheet
	bind:open
	{title}
	description={contextLabel ? `Đang ghi cho: ${contextLabel}` : undefined}
>
	<div class="mt-2 flex flex-col gap-4">
		{#if processing || phase === 'recorded'}
			<div class="flex flex-col items-center gap-2 rounded-block border border-line-soft bg-mint-50 p-4 text-center">
				<span class="flex size-14 items-center justify-center rounded-pill bg-white text-green-700 shadow-inset-ring">
					<Icon name="giong-noi" size={28} strokeWidth={1.75} />
				</span>
				<p class="m-0 text-15 font-medium text-ink">
					{processing ? 'Đang xử lý bản ghi…' : 'Đã ghi xong'}
				</p>
				<p class="m-0 type-caption text-ink-2">
					{processing ? 'Em đang chuyển lời và phân tích câu nói.' : `Độ dài ${timeLabel}. Cô chờ em xử lý nhé.`}
				</p>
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
				title="Em chưa nghe rõ"
				description="Cô thử nói lại ngắn hơn hoặc chọn chip/gõ tay giúp em."
			/>
		{:else if phase === 'recording'}
			<div class="flex flex-col items-center gap-3 rounded-block border border-line-soft bg-mint-50 p-4 text-center" aria-live="polite">
				<span class="relative flex size-20 items-center justify-center rounded-pill bg-gradient-avatar text-white">
					<span class="absolute inset-0 rounded-pill animate-pulse-ring bg-green-action/40" aria-hidden="true"></span>
					<Icon name="mic" size={32} strokeWidth={1.75} />
				</span>
				<p class="m-0 text-18 font-semibold tabular-nums text-green-700">Đang nghe… {timeLabel}</p>
				<p class="m-0 type-caption text-ink-2">Tối đa {maxSeconds} giây · Thả hoặc bấm Dừng để gửi</p>
				<div class="flex gap-2">
					<Button variant="primary" size="l" onclick={stopRecording}>Dừng</Button>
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
					onclick={startRecording}
				>
					<Icon name="mic" size={34} strokeWidth={1.75} />
				</button>
				<p class="m-0 text-15 font-medium text-ink">Bấm để bắt đầu nói</p>
				<p class="m-0 type-caption text-ink-2">Tối đa {maxSeconds} giây · Không tự lưu khi chưa xác nhận</p>
			</div>
		{/if}

		{#if asrLow && !processing && phase !== 'recording'}
			<Button variant="primary" size="l" full onclick={retry}>Nói lại</Button>
		{/if}
		{#if !processing && phase !== 'recording' && phase !== 'recorded' && phase !== 'requesting'}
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
