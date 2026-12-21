<script lang="ts">
	import { untrack } from 'svelte';
	import { Button, ButtonLink, Chip, Icon, SectionHeader, TextField } from '#lib/components';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { homeCopy, homeDomains, homeRoutes } from '../constants';
	import type { HomeField } from '../model';

	interface Props {
		initialField?: HomeField;
	}

	let { initialField = 'crop' }: Props = $props();
	let field = $state<HomeField>(untrack(() => initialField));
	let question = $state('');

	function voiceHref(value: string = homeCopy.voicePrompt, selected: HomeField = field): string {
		const base = resolve(homeRoutes.voice);
		const params = new URLSearchParams();
		if (value) params.set('q', value);
		params.set('field', selected);
		return `${base}?${params.toString()}`;
	}

	function diagnosisHref(): string {
		return `${resolve(homeRoutes.diagnosis)}?field=${field}`;
	}

	function submitQuestion(event: SubmitEvent): void {
		event.preventDefault();
		void goto(voiceHref(question.trim()));
	}
</script>

<section aria-label={homeCopy.aiTitle} class="flex flex-col gap-2 px-5 pt-[22px]">
	<SectionHeader title={homeCopy.aiTitle} />
	<p class="m-0 type-body text-ink-2">{homeCopy.aiSubtitle}</p>

	<fieldset
		class="m-0 flex flex-wrap items-center gap-2 border-0 p-0"
		aria-label={homeCopy.aiDomainLabel}
	>
		{#each homeDomains as domain (domain.value)}
			<Chip
				variant="domain"
				icon={domain.icon}
				selected={field === domain.value}
				onclick={() => (field = domain.value)}
			>
				{domain.label}
			</Chip>
		{/each}
	</fieldset>

	<form
		class="mt-1 flex flex-col gap-2.5"
		action={resolve(homeRoutes.voice)}
		method="get"
		onsubmit={submitQuestion}
	>
		<TextField
			label={homeCopy.aiInputLabel}
			placeholder={homeCopy.aiInputPlaceholder}
			name="q"
			bind:value={question}
		/>
		<div class="flex flex-wrap items-center gap-2">
			<ButtonLink href={resolve(homeRoutes.voice)} variant="tonal-green" size="m" class="gap-1.5">
				<Icon name="mic" size={20} strokeWidth={1.85} />
				{homeCopy.aiMic}
			</ButtonLink>
			<ButtonLink href={diagnosisHref()} variant="tonal-green" size="m" class="gap-1.5">
				<Icon name="camera" size={20} strokeWidth={1.75} />
				{homeCopy.aiImage}
			</ButtonLink>
			<Button type="submit" variant="primary" size="m" class="ml-auto gap-1.5">
				<Icon name="hoi-dap" size={19} strokeWidth={1.85} />
				{homeCopy.aiSubmit}
			</Button>
		</div>
	</form>

	<div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-15">
		<a
			href={`${resolve(homeRoutes.voice)}?history=1`}
			class="inline-flex min-h-11 items-center gap-1 font-medium text-green-700 no-underline"
		>
			{homeCopy.aiHistory}
			<Icon name="chevrons-right" size={18} strokeWidth={1.75} />
		</a>
		<a
			href={`${resolve(homeRoutes.diagnosis)}?view=history`}
			class="inline-flex min-h-11 items-center gap-1 font-medium text-green-700 no-underline"
		>
			{homeCopy.aiScanHistory}
			<Icon name="chevrons-right" size={18} strokeWidth={1.75} />
		</a>
	</div>

	<div class="flex flex-col gap-1.5">
		<span class="type-caption font-medium text-ink-2">{homeCopy.aiSuggestedTitle}</span>
		{#each homeCopy.suggestedQuestions as item (item.id)}
			<a
				href={voiceHref(item.question)}
				class="flex min-h-11 items-center gap-2.5 rounded-card border border-card-border-soft bg-white px-3 text-15 text-ink no-underline active:scale-[0.99]"
			>
				<Icon name="hoi-dap" size={18} strokeWidth={1.75} class="shrink-0 text-green-700" />
				<span class="flex-1">{item.question}</span>
				<Icon name="chevron-right" size={18} strokeWidth={1.75} class="shrink-0 text-ink-disabled" />
			</a>
		{/each}
	</div>
</section>
