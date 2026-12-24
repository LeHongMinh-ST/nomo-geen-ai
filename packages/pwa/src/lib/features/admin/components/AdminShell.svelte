<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import type { IconName } from '#lib/icons/paths';
	import { page } from '$app/state';
	import { adminCopy, adminRoutes } from '../constants';
	import type { AdminUser } from '../types';

	interface Props {
		admin: AdminUser;
		onLogout: () => void | Promise<void>;
		children: Snippet;
	}

	let { admin, onLogout, children }: Props = $props();

	let navOpen = $state(false);
	let loggingOut = $state(false);

	const pathname = $derived(page.url.pathname.replace(/\/+$/, '') || '/');
	const navItems = $derived<{ href: string; label: string; icon: IconName }[]>([
		{ href: adminRoutes.subscriptions, label: adminCopy.shell.subscriptions, icon: 'clock' },
		{ href: adminRoutes.plans, label: adminCopy.shell.plans, icon: 'briefcase' },
		{ href: adminRoutes.households, label: adminCopy.shell.households, icon: 'nha-vuon' }
	]);
	const roleLabel = $derived(admin.role === 'ADMIN' ? 'Quản trị viên' : 'Biên tập viên');

	function isActive(href: string): boolean {
		if (href === adminRoutes.subscriptions) return pathname === adminRoutes.subscriptions;
		return pathname === href || pathname.startsWith(`${href}/`);
	}

	$effect(() => {
		pathname;
		navOpen = false;
	});

	$effect(() => {
		if (!navOpen) return;
		const onKey = (event: KeyboardEvent) => {
			if (event.key === 'Escape') navOpen = false;
		};
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	});

	async function logout(): Promise<void> {
		if (loggingOut) return;
		loggingOut = true;
		try {
			await onLogout();
		} finally {
			loggingOut = false;
		}
	}
</script>

<header class="admin-topbar">
	<button
		type="button"
		class="admin-menu-btn"
		aria-label={navOpen ? adminCopy.shell.menuClose : adminCopy.shell.menu}
		aria-expanded={navOpen}
		aria-controls="admin-nav"
		onclick={() => (navOpen = !navOpen)}
	>
		<Icon name="menu" size={20} />
	</button>
	<a class="admin-brand" href={adminRoutes.subscriptions}>
		<img src="/icon-192.png" alt="" width="26" height="26" />
		<span>NomoGreen</span>
	</a>
	<span class="admin-brand-tag">{adminCopy.portalTag}</span>
	<div class="admin-topbar-user">
		<span>{admin.displayName} · {roleLabel}</span>
		<button type="button" onclick={() => void logout()} disabled={loggingOut}>
			{loggingOut ? adminCopy.shell.loggingOut : adminCopy.shell.logout}
		</button>
	</div>
</header>

<div class="admin-shell">
	<button
		type="button"
		class="admin-sidebar-overlay{navOpen ? ' open' : ''}"
		aria-label={adminCopy.shell.menuClose}
		tabindex={navOpen ? 0 : -1}
		onclick={() => (navOpen = false)}
	></button>
	<aside
		id="admin-nav"
		class="admin-sidebar{navOpen ? ' open' : ''}"
		aria-label={adminCopy.shell.nav}
	>
		<nav class="admin-nav">
			{#each navItems as item (item.href)}
				<a
					href={item.href}
					class="admin-nav-item{isActive(item.href) ? ' active' : ''}"
					aria-current={isActive(item.href) ? 'page' : undefined}
				>
					<Icon name={item.icon} size={18} />
					{item.label}
				</a>
			{/each}
		</nav>
	</aside>
	<main class="admin-main">
		{@render children()}
	</main>
</div>
