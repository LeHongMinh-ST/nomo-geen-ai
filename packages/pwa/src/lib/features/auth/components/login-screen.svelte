<script lang="ts">
	import { Button, HeaderLandscape, InlineBanner, TextField, TextLink } from '#lib/components';
	import { apiErrorMessage } from '#lib/kernel/api';
	import { goto } from '$app/navigation';
	import { asset, resolve } from '$app/paths';
	import { authCopy, authRoutes } from '../constants';
	import { login } from '../store.svelte';
	import { validateAccount } from '../validation';

	let username = $state('');
	let usernameError = $state('');
	let password = $state('');
	let passwordError = $state('');
	let showPassword = $state(false);
	let notice = $state('');
	let errorMessage = $state('');
	let submitting = $state(false);

	function clearFeedback(): void {
		notice = '';
		errorMessage = '';
	}

	function handleUsernameInput(): void {
		usernameError = '';
		clearFeedback();
	}

	function handlePasswordInput(): void {
		passwordError = '';
		clearFeedback();
	}

	async function submitAccount(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		const errors = validateAccount(username, password);
		usernameError = errors.username ?? '';
		passwordError = errors.password ?? '';
		clearFeedback();
		if (usernameError || passwordError || submitting) return;
		submitting = true;
		try {
			await login(username.trim(), password);
			await goto(resolve(authRoutes.home), { replaceState: true });
		} catch (error) {
			errorMessage = apiErrorMessage(error);
		} finally {
			submitting = false;
		}
	}

	function handleForgotPassword(): void {
		clearFeedback();
		notice = authCopy.feedback.forgotPending;
	}
</script>

<svelte:head>
	<title>{authCopy.metaTitle}</title>
	<meta name="description" content={authCopy.metaDescription} />
</svelte:head>

<div class="app-frame flex min-h-dvh flex-col bg-white">
	<div class="relative h-[250px] shrink-0 overflow-hidden">
		<HeaderLandscape class="absolute inset-x-0 top-0 h-full w-full" />
		<div class="safe-top-login relative z-10 flex flex-col items-center px-5 text-center">
			<img
				src={asset('logo-nomogreen-wordmark.webp')}
				alt={authCopy.logoAlt}
				width="167"
				height="30"
				class="block h-[30px] w-[167px]"
			/>
			<p class="type-caption m-0 mt-1.5 text-ink-2">{authCopy.tagline}</p>
		</div>
	</div>

	<div class="safe-pb-login relative z-20 -mt-3 flex flex-1 flex-col rounded-t-[28px] bg-white px-5 pt-5">
		<h1 class="type-display m-0 text-ink">{authCopy.title}</h1>
		<p class="type-body m-0 mt-1 text-ink-2">{authCopy.subtitle}</p>

		<div class="mt-4">
			{#snippet passwordTrailing()}
				<button
					type="button"
					aria-label={showPassword
						? authCopy.account.hidePasswordLabel
						: authCopy.account.showPasswordLabel}
					aria-pressed={showPassword}
					class="inline-flex min-h-11 items-center justify-center rounded-pill px-2 text-13 font-medium text-green-700 transition-transform duration-150 active:scale-95"
					onclick={() => (showPassword = !showPassword)}
				>
					{showPassword ? authCopy.account.hidePassword : authCopy.account.showPassword}
				</button>
			{/snippet}

			<form class="animate-fade-in flex flex-col" onsubmit={submitAccount} novalidate>
				<TextField
					bind:value={username}
					label={authCopy.account.usernameLabel}
					placeholder={authCopy.account.usernamePlaceholder}
					autocomplete="username"
					autocapitalize="none"
					spellcheck={false}
					enterkeyhint="next"
					error={usernameError || undefined}
					inputClass="text-17 font-medium"
					oninput={handleUsernameInput}
				/>
				<TextField
					class="mt-3"
					bind:value={password}
					label={authCopy.account.passwordLabel}
					placeholder={authCopy.account.passwordPlaceholder}
					type={showPassword ? 'text' : 'password'}
					autocomplete="current-password"
					enterkeyhint="go"
					error={passwordError || undefined}
					inputClass="text-17 font-medium"
					trailing={passwordTrailing}
					oninput={handlePasswordInput}
				/>
				<div class="flex justify-end">
					<TextLink tone="blue" onclick={handleForgotPassword}>
						{authCopy.account.forgotPassword}
					</TextLink>
				</div>
				{#if errorMessage}
					<InlineBanner tone="danger" description={errorMessage} class="mb-3" />
				{/if}
				<Button type="submit" variant="primary" size="l" full loading={submitting} disabled={submitting}>
					{authCopy.account.button}
				</Button>
			</form>

			<p class="m-0 mt-4 flex min-h-11 items-center justify-center gap-1.5 text-15 text-ink-2">
				<span>{authCopy.account.registerPrompt}</span>
				<TextLink href={authRoutes.register} class="font-semibold">
					{authCopy.account.registerAction}
				</TextLink>
			</p>

			{#if notice}
				<p
					role="status"
					aria-live="polite"
					class="m-0 mt-3 rounded-block-sm bg-mint-50 px-3 py-2.5 text-13 leading-[18px] font-medium text-green-700"
				>
					{notice}
				</p>
			{/if}
		</div>

		<p class="m-0 mt-auto pt-4 text-center text-12 leading-4 text-ink-2">
			{authCopy.legal.before}<a
				href={authCopy.legal.termsHref}
				class="font-medium text-blue-600 no-underline">{authCopy.legal.terms}</a
			>{authCopy.legal.middle}<a
				href={authCopy.legal.privacyHref}
				class="font-medium text-blue-600 no-underline">{authCopy.legal.privacy}</a
			>{authCopy.legal.after}
		</p>
	</div>
</div>
