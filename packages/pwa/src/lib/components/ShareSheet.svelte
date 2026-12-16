<script lang="ts">
	import type { Snippet } from 'svelte';
	import BottomSheet from './BottomSheet.svelte';
	import Button from './Button.svelte';
	import Icon from './Icon.svelte';

	interface Props {
		open?: boolean;
		title?: string;
		text?: string;
		url?: string;
		onCopied?: (url: string) => void;
		onShared?: () => void;
		children?: Snippet;
	}

	let {
		open = $bindable(false),
		title = 'Chia sẻ',
		text = '',
		url = '',
		onCopied,
		onShared,
		children
	}: Props = $props();

	let status = $state<'idle' | 'copied' | 'error'>('idle');
	const canNativeShare = $derived(typeof navigator !== 'undefined' && 'share' in navigator);

	async function copyLink() {
		if (!url) return;
		try {
			await navigator.clipboard?.writeText(url);
			status = 'copied';
			onCopied?.(url);
		} catch {
			status = 'error';
		}
	}

	async function nativeShare() {
		if (!canNativeShare) return;
		try {
			await navigator.share({ title, text, url });
			onShared?.();
			open = false;
		} catch {
			// Người dùng hủy hộp thoại chia sẻ của hệ điều hành.
		}
	}
</script>

<BottomSheet bind:open {title}>
	{#if url || text}
		<div class="rounded-block border border-line-soft bg-surface-tint p-3">
			{#if text}<p class="m-0 text-15 text-ink">{text}</p>{/if}
			{#if url}<p class="m-0 mt-1 break-all type-caption text-ink-2">{url}</p>{/if}
		</div>
	{/if}
	<div class="mt-2 flex flex-col gap-2.5">
		{#if url}
			<Button
				variant="tonal-green"
				size="m"
				full
				onclick={() => {
					void copyLink();
				}}
			>
				<Icon name={status === 'copied' ? 'check' : 'plus'} size={20} strokeWidth={1.75} />
				{status === 'copied' ? 'Đã sao chép liên kết' : 'Sao chép liên kết'}
			</Button>
		{/if}
		{#if canNativeShare}
			<Button
				variant="primary"
				size="l"
				full
				onclick={() => {
					void nativeShare();
				}}
			>
				<Icon name="send" size={20} strokeWidth={1.75} />
				Chia sẻ qua ứng dụng
			</Button>
		{/if}
		{#if children}{@render children()}{/if}
		{#if status === 'error'}
			<p class="m-0 type-caption text-red-ink">Không thể sao chép. Vui lòng thử lại.</p>
		{/if}
		<Button variant="tonal-green" size="dialog" full onclick={() => (open = false)}>Đóng</Button>
	</div>
</BottomSheet>
