<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import StatusEdge from '#lib/components/StatusEdge.svelte';
	import { goBack } from '#lib/kernel/navigation/app-navigation';
	import { supportHotline } from '#lib/kernel/support';
	import { resolve } from '$app/paths';
	import { errorCopy, errorKind } from '../model';
	import ErrorScene from './ErrorScene.svelte';

	interface Props {
		status: number;
	}

	let { status }: Props = $props();

	const kind = $derived(errorKind(status));
	const copy = $derived(errorCopy[kind]);

	/**
	 * An unknown address loads the app afresh, which empties the in-app history, so ask
	 * the browser whether the previous page was ours before falling back to home.
	 */
	function back(): void {
		const { navigation } = window as Window & { navigation?: { canGoBack: boolean } };
		const cameFromApp =
			navigation?.canGoBack ??
			(history.length > 1 && document.referrer.startsWith(`${location.origin}/`));
		if (cameFromApp) history.back();
		else goBack(resolve('/home'));
	}
</script>

<svelte:head>
	<title>{copy.title} — NomoGreen AI</title>
	<meta name="description" content={copy.title} />
</svelte:head>

{#snippet line(d: string, size: number)}
	<svg
		aria-hidden="true"
		width={size}
		height={size}
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="1.9"
		stroke-linecap="round"
		stroke-linejoin="round"
	>
		<path {d} />
	</svg>
{/snippet}

<div class="app-frame screen">
	<StatusEdge color={kind === 'server' ? '#8FB3C3' : '#BFE2F3'} />
	<div class="scene"><ErrorScene {kind} {status} /></div>
	{#if kind !== 'server'}
		<button type="button" class="ng-btn round" aria-label="Quay lại" onclick={back}>
			<Icon name="arrow-left" size={22} strokeWidth={1.85} />
		</button>
	{/if}

	<main>
		<h1>{copy.title}</h1>
		<p class="message">{copy.message}</p>

		<div class="actions">
			{#if kind === 'request'}
				<button type="button" class="ng-btn action action--main" onclick={back}>
					{@render line('M20 12H4M10 6l-6 6 6 6', 20)}
					Quay lại sửa
				</button>
				<a class="action" href={resolve('/home')}>Về Trang chủ</a>
			{:else if kind === 'missing'}
				<a class="action action--main" href={resolve('/home')}>
					{@render line('M3 11.5L12 3.5l9 8M5.5 9.5V20.5h13V9.5', 20)}
					Về Trang chủ
				</a>
				<a class="action" href={resolve('/voice')}>
					<Icon name="mic" size={20} strokeWidth={2} class="text-green-700" />
					Hỏi AI
				</a>
			{:else}
				<button type="button" class="ng-btn action action--main" onclick={() => location.reload()}>
					{@render line('M20 12a8 8 0 1 1-2.6-5.9M20 3v5h-5', 20)}
					Thử lại
				</button>
				<a class="action" href={resolve('/home')}>Về Trang chủ</a>
			{/if}
		</div>

		<footer>
			<span>Mã lỗi {status}</span>
			<a href={supportHotline.href}>
				{@render line(
					'M6.6 3H4.5A1.5 1.5 0 0 0 3 4.6C3.6 13.3 10.7 20.4 19.4 21a1.5 1.5 0 0 0 1.6-1.5v-3.2l-4.7-1.9-2 2.2a13 13 0 0 1-6.9-6.9l2.2-2z',
					18
				)}
				Gọi hỗ trợ {supportHotline.number}
			</a>
		</footer>
	</main>
</div>

<style>
	.screen {
		display: flex;
		flex-direction: column;
		background: #ffffff;
		color: #10261a;
	}
	/* Full picture on a tall phone; on a short one the sky is cropped so the buttons still fit. */
	.scene {
		flex-shrink: 0;
		height: clamp(340px, 54dvh, 456px);
	}
	.round {
		position: absolute;
		top: max(48px, calc(env(safe-area-inset-top, 0px) + 8px));
		left: 12px;
		display: flex;
		width: 44px;
		height: 44px;
		align-items: center;
		justify-content: center;
		border-radius: 999px;
		background: #ffffff;
	}
	main {
		position: relative;
		display: flex;
		flex: 1;
		flex-direction: column;
		box-sizing: border-box;
		margin-top: -30px;
		padding: 30px 24px calc(32px + env(safe-area-inset-bottom, 0px));
		border-radius: 30px 30px 0 0;
		background: #ffffff;
	}
	h1 {
		margin: 0;
		font-size: 1.6875rem;
		font-weight: 600;
		line-height: 1.3;
		text-wrap: balance;
	}
	.message {
		margin: 8px 0 0;
		color: #3f5560;
		font-size: 1.0625rem;
		line-height: 1.53;
	}
	.actions {
		display: grid;
		gap: 10px;
		margin: 24px 0;
	}
	.action {
		display: flex;
		min-height: 54px;
		box-sizing: border-box;
		align-items: center;
		justify-content: center;
		gap: 10px;
		border: 1px solid #dce6df;
		border-radius: 999px;
		background: #ffffff;
		color: #10261a;
		font-size: 1.0625rem;
		text-decoration: none;
	}
	.action--main {
		min-height: 56px;
		border: 0;
		background: #1e8b3c;
		box-shadow: 0 6px 16px rgba(30, 139, 60, 0.24);
		color: #ffffff;
		font-weight: 500;
	}
	footer {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 4px 12px;
		margin-top: auto;
		color: #5f6f66;
		font-size: 0.9375rem;
	}
	footer a {
		display: flex;
		min-height: 44px;
		align-items: center;
		gap: 8px;
		color: #1b7a34;
		font-weight: 500;
		text-decoration: none;
	}
</style>
