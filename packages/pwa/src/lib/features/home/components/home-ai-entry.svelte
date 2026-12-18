<script lang="ts">
	import { Button, ButtonLink, Icon, SectionHeader, TextField } from '#lib/components';
	import { resolve } from '$app/paths';
	import { homeCopy, homeRoutes } from '../constants';

	function voiceHref(value: string = homeCopy.voicePrompt): string {
		const base = resolve(homeRoutes.voice);
		return value ? `${base}?q=${encodeURIComponent(value)}` : base;
	}
</script>

<section aria-label={homeCopy.aiTitle} class="flex flex-col gap-2 px-5 pt-[22px]">
	<SectionHeader title={homeCopy.aiTitle} actionLabel={homeCopy.aiCenter} actionHref={homeRoutes.ai} />
	<p class="m-0 type-body text-ink-2">{homeCopy.aiSubtitle}</p>

	<form class="mt-2 flex flex-col gap-2.5" action={homeRoutes.ai} method="get">
		<TextField
			label={homeCopy.aiInputLabel}
			placeholder={homeCopy.aiInputPlaceholder}
			name="q"
		/>
		<div class="flex flex-wrap items-center gap-2">
			<ButtonLink href={resolve(homeRoutes.voice)} variant="tonal-green" size="m" class="gap-1.5">
				<Icon name="mic" size={20} strokeWidth={1.85} />
				{homeCopy.aiMic}
			</ButtonLink>
			<ButtonLink href={resolve(homeRoutes.diagnosis)} variant="tonal-green" size="m" class="gap-1.5">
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
			href={homeRoutes.ai}
			class="inline-flex min-h-11 items-center gap-1 font-medium text-green-700 no-underline"
		>
			{homeCopy.aiHistory}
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
