<script lang="ts">
	import '#lib/styles/admin.css';
	import type { Snippet } from 'svelte';
	import {
		AdminShell,
		adminCopy,
		adminState,
		logoutAdmin
	} from '#lib/features/admin';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';

	let { children }: { children: Snippet } = $props();

	const path = $derived(page.url.pathname.replace(/\/+$/, '') || '/');
	const isLogin = $derived(path === '/admin/login');
	const admin = $derived(adminState.admin);

	let loggingOut = $state(false);

	async function logoutAndLeave(): Promise<void> {
		if (loggingOut) return;
		loggingOut = true;
		try {
			await logoutAdmin();
		} catch {
			// The local session is already cleared by logoutAdmin.
		} finally {
			loggingOut = false;
			await goto('/admin/login', { replaceState: true });
		}
	}
</script>

<div class="admin-portal">
	{#if isLogin}
		{@render children()}
	{:else if !admin}
		<div class="admin-login-page">
			<div class="admin-login-card">
				<p class="admin-muted" role="status">Đang kiểm tra phiên quản trị…</p>
			</div>
		</div>
	{:else if admin.role === 'EDITOR'}
		<header class="admin-topbar">
			<span class="admin-brand">
				<img src="/icon-192.png" alt="" width="26" height="26" />
				<span>NomoGreen</span>
			</span>
			<span class="admin-brand-tag">{adminCopy.portalTag}</span>
			<div class="admin-topbar-user">
				<span>{admin.displayName}</span>
				<button type="button" onclick={() => void logoutAndLeave()} disabled={loggingOut}>
					{loggingOut ? adminCopy.shell.loggingOut : adminCopy.shell.logout}
				</button>
			</div>
		</header>
		<div class="admin-login-page">
			<div class="admin-login-card">
				<h1 class="admin-login-title">{adminCopy.shell.editorTitle}</h1>
				<p class="admin-login-lead">{adminCopy.shell.editorDescription}</p>
				<button
					type="button"
					class="admin-btn admin-btn-secondary"
					onclick={() => void logoutAndLeave()}
					disabled={loggingOut}
				>
					{loggingOut ? adminCopy.shell.loggingOut : adminCopy.shell.logout}
				</button>
			</div>
		</div>
	{:else}
		<AdminShell {admin} onLogout={logoutAndLeave}>
			{@render children()}
		</AdminShell>
	{/if}
</div>
