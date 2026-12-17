<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import ButtonLink from '#lib/components/ButtonLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { cn } from '#lib/utils/cn';
	import { safetyCopy } from '../constants';
	import type { ExtensionContact } from '../types';

	interface Props {
		contact?: ExtensionContact | null;
		label?: string;
		loading?: boolean;
		error?: string;
		onRetry?: () => void;
		onCall?: (phone: string) => void;
		disabled?: boolean;
		class?: string;
	}

	let {
		contact,
		label = safetyCopy.extension.label,
		loading = false,
		error,
		onRetry,
		onCall,
		disabled = false,
		class: className = ''
	}: Props = $props();
</script>

<section
	class={cn(
		'flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4 text-ink',
		className
	)}
	aria-label={label}
>
	<h3 class="m-0 text-17 font-semibold text-ink">{label}</h3>

	{#if loading}
		<div class="flex flex-col gap-2" role="status">
			<Skeleton class="h-5 w-1/2" />
			<Skeleton class="h-4 w-2/3" />
			<Skeleton class="h-11 w-full rounded-pill" />
			<p class="m-0 type-caption text-ink-2">{safetyCopy.redAlert.contactLoading}</p>
		</div>
	{:else if error}
		<InlineBanner
			tone="danger"
			description={error}
			actionLabel={onRetry ? safetyCopy.common.retry : undefined}
			onAction={onRetry}
		/>
	{:else if contact}
		<div class="flex items-start gap-3">
			<span class="flex size-11 shrink-0 items-center justify-center rounded-pill bg-blue-50 text-blue-600">
				<Icon name="chuyen-gia" size={22} strokeWidth={1.75} />
			</span>
			<div class="flex min-w-0 flex-1 flex-col gap-0.5">
				<span class="text-16 font-semibold text-ink">{contact.name}</span>
				{#if contact.role || contact.area}
					<span class="type-caption text-ink-2">
						{[contact.role, contact.area].filter(Boolean).join(' · ')}
					</span>
				{/if}
				<span class="text-15 font-medium text-blue-600">{contact.phone}</span>
			</div>
		</div>
		{#if contact.hours}
			<p class="m-0 type-caption text-ink-2">{safetyCopy.extension.hours(contact.hours)}</p>
		{/if}
		{#if contact.support}
			<p class="m-0 type-caption text-ink-2">{safetyCopy.extension.support(contact.support)}</p>
		{/if}
		{#if disabled}
			<Button variant="secondary" size="m" full disabled>
				{safetyCopy.extension.call(contact.phone)}
			</Button>
		{:else}
			<ButtonLink
				href={`tel:${contact.phone}`}
				variant="secondary"
				size="m"
				full
				aria-label={`${safetyCopy.extension.call(contact.phone)} ${contact.name}`}
				onclick={() => onCall?.(contact.phone)}
			>
				<Icon name="chuyen-gia" size={18} strokeWidth={1.75} />
				{safetyCopy.extension.call(contact.phone)}
			</ButtonLink>
		{/if}
	{:else}
		<InlineBanner tone="warn" description={safetyCopy.extension.empty} />
	{/if}
</section>
