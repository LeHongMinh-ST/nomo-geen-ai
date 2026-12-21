<script lang="ts">
	import { Avatar, Badge, Button, Card, Icon, Skeleton } from '#lib/components';
	import { cn } from '#lib/utils/cn';
	import { profileComponentsCopy } from '../constants';

	interface Props {
		name: string;
		subtitle?: string;
		locationLabel?: string;
		phoneMasked?: string;
		roleLabel?: string;
		avatarSrc?: string;
		editLabel?: string;
		loading?: boolean;
		disabled?: boolean;
		class?: string;
		onEdit?: () => void;
	}

	let {
		name,
		subtitle,
		locationLabel,
		phoneMasked,
		roleLabel = profileComponentsCopy.header.defaultRole,
		avatarSrc,
		editLabel = profileComponentsCopy.header.editLabel,
		loading = false,
		disabled = false,
		class: className = '',
		onEdit
	}: Props = $props();

	const copy = profileComponentsCopy.header;
</script>

<Card
	class={cn(
		'flex flex-col gap-3 rounded-[22px] border-0 p-4 shadow-[0_1px_2px_rgba(16,38,26,0.05),0_6px_18px_rgba(16,38,26,0.07)]',
		className
	)}
>
	{#if loading}
		<div class="flex items-center gap-3" role="status" aria-label={copy.loadingLabel}>
			<Skeleton class="size-14 shrink-0 rounded-pill" />
			<div class="flex min-w-0 flex-1 flex-col gap-2">
				<Skeleton class="h-5 w-2/3" />
				<Skeleton class="h-4 w-1/2" />
			</div>
		</div>
	{:else}
		<div class="flex items-center gap-3">
			<Avatar name={name} src={avatarSrc} size="lg" />
			<div class="flex min-w-0 flex-1 flex-col gap-1">
				<div class="flex flex-wrap items-center gap-2">
					<h1 class="m-0 truncate text-19 leading-7 font-semibold text-ink">{name}</h1>
					<Badge tone="safe" showIcon={false}>{roleLabel}</Badge>
				</div>
				{#if subtitle}
					<p class="m-0 type-caption text-ink-2">{subtitle}</p>
				{/if}
				<div class="flex flex-col gap-0.5">
					{#if locationLabel}
						<p class="m-0 flex items-center gap-1 type-caption text-ink-2">
							<Icon name="vi-tri" size={15} strokeWidth={1.75} class="shrink-0 text-green-700" />
							{locationLabel}
						</p>
					{/if}
					<p class="m-0 flex items-center gap-1 type-caption text-ink-2">
						<Icon name="chuyen-gia" size={15} strokeWidth={1.75} class="shrink-0 text-green-700" />
						{phoneMasked || copy.noPhone}
					</p>
				</div>
			</div>
		</div>
		{#if onEdit}
			<Button variant="tonal-green" size="m" full {disabled} onclick={onEdit}>
				{editLabel}
			</Button>
		{/if}
	{/if}
</Card>
