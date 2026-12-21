<script lang="ts">
	import { Switch } from '#lib/components';
	import { cn } from '#lib/utils/cn';
	import { profileComponentsCopy } from '../constants';

	interface Props {
		largeText?: boolean;
		previewText?: string;
		disabled?: boolean;
		class?: string;
		onchange?: (largeText: boolean) => void;
	}

	let {
		largeText = $bindable(false),
		previewText = profileComponentsCopy.textScale.previewText,
		disabled = false,
		class: className = '',
		onchange
	}: Props = $props();

	const copy = profileComponentsCopy.textScale;
</script>

<section class={cn('flex flex-col gap-2', className)} aria-label={copy.title}>
	<div
		class="rounded-[22px] bg-white px-4 py-2.5"
		style="box-shadow: 0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07)"
	>
		<Switch
			checked={largeText}
			label={copy.label}
			description={copy.description}
			{disabled}
			onchange={(checked) => {
				largeText = checked;
				onchange?.(checked);
			}}
		/>
	</div>
	<div class="rounded-block border border-card-border-soft bg-surface-tint p-3">
		<p class="m-0 type-caption text-ink-2">{copy.previewLabel}</p>
		<p
			class="m-0 mt-1 text-ink transition-[font-size] duration-200 motion-reduce:transition-none"
			style:font-size={largeText ? '17.25px' : '15px'}
			style:line-height={largeText ? '25.3px' : '22px'}
		>
			{previewText}
		</p>
	</div>
	<p class="m-0 type-caption text-ink-2">{copy.note}</p>
</section>
