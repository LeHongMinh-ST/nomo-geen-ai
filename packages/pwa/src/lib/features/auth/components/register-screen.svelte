<script lang="ts">
	import { Button, InlineBanner, PageHeader, TextField, TextLink } from '#lib/components';
	import { apiErrorMessage } from '#lib/kernel/api';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { authCopy } from '../constants';
	import { authRoutes } from '../routes';
	import { register } from '../store.svelte';
	import { type RegisterErrors, validateRegister } from '../validation';

	let displayName = $state('');
	let username = $state('');
	let password = $state('');
	let provinceCode = $state('');
	let communeCode = $state('');
	let errors = $state<RegisterErrors>({});
	let errorMessage = $state('');
	let submitting = $state(false);

	function clearFeedback(): void {
		errorMessage = '';
	}

	async function submitRegister(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		errors = validateRegister({ displayName, username, password, provinceCode, communeCode });
		clearFeedback();
		if (Object.values(errors).some(Boolean) || submitting) return;
		submitting = true;
		try {
			await register({
				displayName: displayName.trim(),
				loginIdentifier: username.trim(),
				password,
				provinceCode: provinceCode.trim(),
				communeCode: communeCode.trim(),
			});
			await goto(resolve(authRoutes.home), { replaceState: true });
		} catch (error) {
			errorMessage = apiErrorMessage(error);
		} finally {
			submitting = false;
		}
	}
</script>

<svelte:head>
	<title>{authCopy.register.metaTitle}</title>
	<meta name="description" content={authCopy.register.metaDescription} />
</svelte:head>

<div class="app-frame flex min-h-dvh flex-col bg-surface-board">
	<PageHeader title={authCopy.register.title} backHref={authRoutes.login} class="bg-surface-board" />

	<main class="safe-pb-page flex flex-1 flex-col px-5 pt-4">
		<h1 class="type-display m-0 text-ink">{authCopy.register.title}</h1>
		<p class="type-body m-0 mt-1 text-ink-2">{authCopy.register.subtitle}</p>

		<form class="animate-fade-in mt-4 flex flex-col" onsubmit={submitRegister} novalidate>
			<TextField
				bind:value={displayName}
				label={authCopy.register.displayNameLabel}
				placeholder={authCopy.register.displayNamePlaceholder}
				autocomplete="name"
				error={errors.displayName}
				inputClass="text-17 font-medium"
				oninput={clearFeedback}
			/>
			<TextField
				class="mt-3"
				bind:value={username}
				label={authCopy.account.usernameLabel}
				placeholder={authCopy.register.usernamePlaceholder}
				autocomplete="username"
				autocapitalize="none"
				spellcheck={false}
				error={errors.username}
				inputClass="text-17 font-medium"
				oninput={clearFeedback}
			/>
			<TextField
				class="mt-3"
				bind:value={password}
				label={authCopy.account.passwordLabel}
				placeholder={authCopy.register.passwordPlaceholder}
				type="password"
				autocomplete="new-password"
				error={errors.password}
				inputClass="text-17 font-medium"
				oninput={clearFeedback}
			/>
			<div class="mt-3 grid grid-cols-2 gap-3">
				<TextField
					bind:value={provinceCode}
					label={authCopy.register.provinceLabel}
					placeholder={authCopy.register.provincePlaceholder}
					autocapitalize="characters"
					spellcheck={false}
					error={errors.provinceCode}
					inputClass="text-17 font-medium"
					oninput={clearFeedback}
				/>
				<TextField
					bind:value={communeCode}
					label={authCopy.register.communeLabel}
					placeholder={authCopy.register.communePlaceholder}
					autocapitalize="characters"
					spellcheck={false}
					error={errors.communeCode}
					inputClass="text-17 font-medium"
					oninput={clearFeedback}
				/>
			</div>

			{#if errorMessage}
				<InlineBanner tone="danger" description={errorMessage} class="mt-3" />
			{/if}

			<Button
				type="submit"
				variant="primary"
				size="l"
				full
				class="mt-4"
				loading={submitting}
				disabled={submitting}
			>
				{authCopy.register.button}
			</Button>
		</form>

		<p class="m-0 mt-4 flex min-h-11 items-center justify-center gap-1.5 text-15 text-ink-2">
			<span>{authCopy.register.loginPrompt}</span>
			<TextLink href={authRoutes.login} class="font-semibold">
				{authCopy.register.loginAction}
			</TextLink>
		</p>
	</main>
</div>
