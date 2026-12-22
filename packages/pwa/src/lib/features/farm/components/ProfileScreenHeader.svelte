<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';

	interface Props {
		title: string;
		onBack: () => void;
		children?: Snippet;
	}

	let { title, onBack, children }: Props = $props();
</script>

<header
	style="position: sticky; top: 0; z-index: 30; padding: max(16px, env(safe-area-inset-top, 0px)) 16px 10px 12px; background: #F6F9F7; display: flex; align-items: center; gap: 8px"
>
	<button
		type="button"
		class="ng-btn"
		aria-label="Quay lại"
		onclick={onBack}
		style="width: 44px; height: 44px; border-radius: 999px; background: #FFFFFF; box-shadow: 0 1px 3px rgba(16,38,26,0.08); display: flex; align-items: center; justify-content: center; flex-shrink: 0"
	>
		<Icon name="arrow-left" size={22} strokeWidth={1.85} />
	</button>
	<h1 style="flex: 1; min-width: 0; margin: 0; font-size: 20px; line-height: 27px; font-weight: 600">
		{title}
	</h1>
	{@render children?.()}
</header>
