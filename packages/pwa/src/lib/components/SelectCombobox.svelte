<script lang="ts">
	import { cn } from '#lib/utils/cn';
	import Icon from './Icon.svelte';
	import type { SelectOption } from './types';

	interface Props {
		label?: string;
		options: SelectOption[];
		value?: string;
		placeholder?: string;
		hint?: string;
		error?: string;
		searchable?: boolean;
		filterLocally?: boolean;
		disabled?: boolean;
		id?: string;
		class?: string;
		onSearch?: (query: string) => void;
		onchange?: (value: string, option: SelectOption | undefined) => void;
	}

	const uid = $props.id();
	let {
		label,
		options,
		value = $bindable(''),
		placeholder = 'Chọn một mục',
		hint,
		error,
		searchable = true,
		filterLocally = true,
		disabled = false,
		id = uid,
		class: className = '',
		onSearch,
		onchange
	}: Props = $props();

	let open = $state(false);
	let query = $state('');
	let rootElement: HTMLDivElement | undefined = $state();

	const selected = $derived(options.find((option) => option.value === value));
	const filtered = $derived(
		!searchable || !filterLocally || !query.trim()
			? options
			: options.filter((option) =>
					`${option.label} ${option.description ?? ''}`
						.toLowerCase()
						.includes(query.trim().toLowerCase())
				)
	);

	$effect(() => {
		if (!open) return;
		const closeOnOutside = (event: PointerEvent) => {
			if (rootElement && !rootElement.contains(event.target as Node)) open = false;
		};
		window.addEventListener('pointerdown', closeOnOutside);
		return () => window.removeEventListener('pointerdown', closeOnOutside);
	});

	function selectOption(option: SelectOption) {
		if (option.disabled) return;
		value = option.value;
		open = false;
		query = '';
		onchange?.(option.value, option);
	}

	function handleSearch(event: Event & { currentTarget: HTMLInputElement }) {
		query = event.currentTarget.value;
		onSearch?.(query);
	}

	function handleGlobalKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') open = false;
	}
</script>

<svelte:window onkeydown={handleGlobalKeydown} />

<div class={cn('flex flex-col gap-1.5', className)}>
	{#if label}
		<label for={id} class="text-15 font-medium text-ink">{label}</label>
	{/if}
	<div class="relative" bind:this={rootElement}>
		<button
			{id}
			type="button"
			aria-haspopup="listbox"
			aria-expanded={open}
			aria-controls={`${id}-listbox`}
			aria-label={label ? `${label}: ${selected?.label ?? placeholder}` : undefined}
			disabled={disabled}
			class={cn(
				'flex min-h-[52px] w-full items-center gap-2 rounded-input border-[1.5px] bg-white px-4 text-left transition-colors focus-visible:border-green-action disabled:cursor-not-allowed disabled:opacity-60',
				error ? 'border-red-500' : 'border-card-border'
			)}
			onclick={() => (open = !open)}
		>
			{#if selected?.icon}
				<Icon name={selected.icon} size={20} strokeWidth={1.75} class="shrink-0 text-green-700" />
			{/if}
			<span
				class={cn(
					'min-w-0 flex-1 truncate text-16',
					selected ? 'text-ink' : 'text-ink-placeholder'
				)}
			>
				{selected?.label ?? placeholder}
			</span>
			<Icon
				name="chevron-down"
				size={18}
				strokeWidth={1.75}
				class={cn('shrink-0 text-ink-2 transition-transform', open && 'rotate-180')}
			/>
		</button>

		{#if open}
			<div class="absolute z-30 mt-1 flex max-h-72 w-full flex-col overflow-hidden rounded-card border-[1.5px] border-card-border bg-white shadow-lift-1">
				{#if searchable}
					<div class="flex items-center gap-2 border-b border-line-soft px-3">
						<Icon name="search" size={18} strokeWidth={1.75} class="shrink-0 text-ink-2" />
						<input
							type="search"
							value={query}
							placeholder="Tìm kiếm…"
							aria-label="Tìm kiếm trong danh sách"
							class="min-h-11 min-w-0 flex-1 bg-transparent text-16 text-ink outline-none placeholder:text-ink-placeholder"
							oninput={handleSearch}
						/>
					</div>
				{/if}
				<div
					id={`${id}-listbox`}
					role="listbox"
					aria-label={label ?? placeholder}
					class="flex max-h-56 flex-col overflow-y-auto p-1"
				>
					{#each filtered as option (option.value)}
						<button
								type="button"
								role="option"
								aria-selected={option.value === value}
								disabled={option.disabled}
								class={cn(
									'flex min-h-11 w-full items-center gap-2 rounded-block-sm px-3 py-2 text-left text-15 transition-colors disabled:cursor-not-allowed disabled:opacity-50',
									option.value === value ? 'bg-mint-50 text-green-700' : 'text-ink active:bg-surface-fill'
								)}
								onclick={() => selectOption(option)}
							>
								{#if option.icon}
									<Icon name={option.icon} size={18} strokeWidth={1.75} class="shrink-0" />
								{/if}
								<span class="flex min-w-0 flex-1 flex-col">
									<span class="truncate">{option.label}</span>
									{#if option.description}
										<span class="truncate type-caption text-ink-2">{option.description}</span>
									{/if}
								</span>
								{#if option.value === value}
									<Icon name="check" size={16} strokeWidth={2.5} class="shrink-0" />
								{/if}
						</button>
					{:else}
						<div class="px-3 py-4 text-center type-body text-ink-2">Không có lựa chọn phù hợp</div>
					{/each}
				</div>
			</div>
		{/if}
	</div>
	{#if error}
		<p class="m-0 flex items-center gap-1 type-caption text-red-ink" role="alert">
			<Icon name="alert-dot" size={14} strokeWidth={2.25} class="shrink-0" />
			{error}
		</p>
	{:else if hint}
		<p class="m-0 type-caption text-ink-2">{hint}</p>
	{/if}
</div>
