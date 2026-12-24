<script lang="ts">
	import AdminButton from '#lib/components/admin/AdminButton.svelte';
	import AdminInput from '#lib/components/admin/AdminInput.svelte';
	import AdminToast from '#lib/components/admin/AdminToast.svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { loginAdmin } from '../admin-session.svelte';
	import { adminCopy, adminRoutes } from '../constants';
	import { adminLoginErrorMessage } from '../errors';
	import type { AdminUser } from '../types';

	interface Props {
		login?: (email: string, password: string) => Promise<AdminUser>;
		onSuccess?: (admin: AdminUser) => void | Promise<void>;
	}

	let {
		login = loginAdmin,
		onSuccess = () => goto(resolve(adminRoutes.subscriptions), { replaceState: true })
	}: Props = $props();

	let email = $state('');
	let password = $state('');
	let toast = $state<{ key: number; message: string } | null>(null);
	let toastSeq = 0;
	let submitting = $state(false);

	function showToast(message: string): void {
		toast = { key: ++toastSeq, message };
	}

	async function submit(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		if (submitting) return;
		if (!email.trim() || !password) {
			showToast(adminCopy.login.missingFields);
			return;
		}
		submitting = true;
		toast = null;
		try {
			const admin = await login(email.trim(), password);
			password = '';
			await onSuccess(admin);
		} catch (cause) {
			showToast(adminLoginErrorMessage(cause));
		} finally {
			submitting = false;
		}
	}
</script>

<div class="admin-login-page">
	<form class="admin-login-card" onsubmit={(event) => void submit(event)} novalidate>
		<div class="admin-login-brand">
			<img src="/icon-192.png" alt="NomoGreen" width="26" height="26" />
			<span>NomoGreen</span>
		</div>
		<div>
			<h1 class="admin-login-title">{adminCopy.login.title}</h1>
			<p class="admin-login-lead">{adminCopy.login.lead}</p>
		</div>
		<AdminInput
			label={adminCopy.login.email}
			type="email"
			name="email"
			autocomplete="username"
			bind:value={email}
			required
			disabled={submitting}
		/>
		<AdminInput
			label={adminCopy.login.password}
			type="password"
			name="password"
			autocomplete="current-password"
			bind:value={password}
			required
			disabled={submitting}
		/>
		<AdminButton type="submit" variant="primary" full loading={submitting}>
			{submitting ? adminCopy.login.submitting : adminCopy.login.submit}
		</AdminButton>
	</form>
	{#if toast}
		{#key toast.key}
			<AdminToast message={toast.message} onDismiss={() => (toast = null)} />
		{/key}
	{/if}
</div>
