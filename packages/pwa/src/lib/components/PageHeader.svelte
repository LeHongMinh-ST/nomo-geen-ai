<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { IconName } from '#lib/icons/paths';
	import { goBackTo, goBack as navigateBack } from '#lib/kernel/navigation/app-navigation';
	import { cn } from '#lib/utils/cn';
	import Icon from './Icon.svelte';
	import StatusEdge from './StatusEdge.svelte';

	interface Props {
		title?: string;
		back?: boolean;
		backHref?: string;
		onBack?: () => void;
		backLabel?: string;
		actionIcon?: IconName;
		actionLabel?: string;
		actionHref?: string;
		onAction?: () => void;
		class?: string;
		children?: Snippet;
	}

	let {
		title,
		back = true,
		backHref,
		onBack,
		backLabel = 'Quay lại',
		actionIcon,
		actionLabel,
		actionHref,
		onAction,
		class: className = '',
		children
	}: Props = $props();

	function goBack() {
		if (onBack) onBack();
		else if (backHref) goBackTo(backHref);
		else navigateBack('/home');
	}

	const hasAction = $derived(Boolean(actionIcon || actionLabel));
</script>

<StatusEdge color="#EEF7FC" />
<header
	class={cn('sticky top-0 z-30', className)}
	style="padding:max(48px, env(safe-area-inset-top, 0px)) 12px 10px;background:linear-gradient(180deg, #EEF7FC 0%, #F6F9F7 100%);display:flex;flex-direction:column;gap:8px;"
>
	<div style="display:flex;align-items:center;gap:8px;">
		{#if back}
			<button
				type="button"
				aria-label={backLabel}
				class="ng-btn"
				onclick={goBack}
				style="width:44px;height:44px;border-radius:999px;background:#FFFFFF;box-shadow:0 1px 3px rgba(16,38,26,0.08);display:flex;align-items:center;justify-content:center;flex-shrink:0;"
			>
				<Icon name="arrow-left" size={22} strokeWidth={1.85} />
			</button>
		{:else}
			<span style="width:44px;height:44px;" aria-hidden="true"></span>
		{/if}

		<h1 style="flex:1;min-width:0;margin:0;font-size:21px;line-height:28px;font-weight:600;color:#10261A;">
			{title ?? ''}
		</h1>

		{#if hasAction}
			{#if actionHref}
				<a
					href={actionHref}
					aria-label={actionLabel ?? ''}
					style="width:44px;height:44px;border-radius:999px;background:#FFFFFF;box-shadow:0 1px 3px rgba(16,38,26,0.08);display:flex;align-items:center;justify-content:center;color:#1B7A34;flex-shrink:0;"
				>
					<Icon name={actionIcon ?? 'plus'} size={22} strokeWidth={1.75} />
				</a>
			{:else}
				<button
					type="button"
					aria-label={actionLabel ?? ''}
					class="ng-btn"
					onclick={onAction}
					style="width:44px;height:44px;border-radius:999px;background:#FFFFFF;box-shadow:0 1px 3px rgba(16,38,26,0.08);display:flex;align-items:center;justify-content:center;color:#1B7A34;flex-shrink:0;"
				>
					<Icon name={actionIcon ?? 'plus'} size={22} strokeWidth={1.75} />
				</button>
			{/if}
		{:else}
			<span style="width:44px;height:44px;" aria-hidden="true"></span>
		{/if}
	</div>
	{#if children}
		<div>{@render children()}</div>
	{/if}
</header>
