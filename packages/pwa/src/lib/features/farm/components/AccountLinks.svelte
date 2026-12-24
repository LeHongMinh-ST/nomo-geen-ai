<script lang="ts">
	import { goto } from '$app/navigation';
	import MenuRow from './MenuRow.svelte';

	interface Props {
		onLogout: () => void;
	}

	let { onLogout }: Props = $props();
</script>

<section aria-label="Tiện ích tài khoản" style="padding: 0 20px">
	<MenuRow icon="star" title="Gói của tôi" onclick={() => void goto('/profile/plan')} />
	<MenuRow icon="cai-dat" title="Cài đặt" onclick={() => void goto('/profile/settings')} />
	<MenuRow icon="hoi-dap" title="Hỗ trợ" onclick={() => void goto('/profile/support')} />
	<MenuRow icon="dang-xuat" title="Đăng xuất" danger onclick={onLogout} />
</section>
