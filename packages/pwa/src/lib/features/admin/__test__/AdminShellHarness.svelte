<script lang="ts">
	import AdminShell from '../components/AdminShell.svelte';
	import type { AdminUser } from '../types';

	interface Props {
		admin: AdminUser;
		onLogout: () => void | Promise<void>;
	}

	let { admin, onLogout }: Props = $props();
</script>

<AdminShell {admin} {onLogout}>
	<p>Nội dung quản trị</p>
</AdminShell>
