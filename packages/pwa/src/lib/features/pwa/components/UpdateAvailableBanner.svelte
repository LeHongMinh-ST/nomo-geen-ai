<script lang="ts">
	import { InlineBanner } from '#lib/components';
	import { cn } from '#lib/utils/cn';
	import { pwaComponentsCopy } from '../constants';

	interface Props {
		available?: boolean;
		versionLabel?: string;
		updating?: boolean;
		dismissible?: boolean;
		disabled?: boolean;
		class?: string;
		onUpdate?: () => void;
		onDismiss?: () => void;
	}

	let {
		available = false,
		versionLabel = '',
		updating = false,
		dismissible = true,
		disabled = false,
		class: className = '',
		onUpdate,
		onDismiss
	}: Props = $props();

	const copy = pwaComponentsCopy.update;
</script>

{#if available}
	<div class={cn(className)}>
		<InlineBanner
			tone="info"
			icon="download"
			title={copy.title}
			description={copy.description(versionLabel)}
			actionLabel={onUpdate && !disabled ? (updating ? copy.updating : copy.update) : undefined}
			onAction={() => !disabled && !updating && onUpdate?.()}
			dismissible={dismissible && Boolean(onDismiss) && !disabled && !updating}
			onDismiss={() => !disabled && !updating && onDismiss?.()}
		/>
		{#if updating}
			<p class="m-0 mt-1 type-caption text-ink-2" role="status">{copy.updating}</p>
		{/if}
	</div>
{/if}
