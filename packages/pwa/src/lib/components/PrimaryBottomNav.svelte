<script lang="ts">
	import { navigatePrimaryPage } from '#lib/kernel/navigation/app-navigation';
	import NgIcon from './NgIcon.svelte';

	interface Props {
		active?: 'home' | 'farm' | 'profile';
	}

	let { active = 'home' }: Props = $props();

	function go(path: string): void {
		navigatePrimaryPage(path);
	}
</script>

<div class="ng-bottom-nav">
	<button
		type="button"
		class="ng-btn"
		aria-label="Trang chủ"
		onclick={() => go('/home')}
		style="display:flex;flex-direction:column;align-items:center;gap:4px;width:110px;font-size:13px;font-weight:500;{active ===
		'home'
			? 'color:rgb(63,125,58);'
			: 'color:rgb(74,92,71);'}"
	>
		<NgIcon
			name="home"
			size={26}
			stroke={active === 'home' ? '#3F7D3A' : '#4A5C47'}
		/>
		Trang chủ
	</button>
	<button
		type="button"
		class="ng-btn"
		aria-label="Hỏi AI"
		onclick={() => go('/voice')}
		style="width:110px;display:flex;flex-direction:column;align-items:center;gap:4px;font-size:13px;font-weight:500;color:rgb(63,125,58);position:relative;top:-24px;"
	>
		<span
			style="width:66px;height:66px;border-radius:50%;background:rgb(63,125,58);display:flex;align-items:center;justify-content:center;box-shadow:rgba(63,125,58,0.35) 0 6px 16px;border:4px solid rgb(245,248,241);"
		>
			<NgIcon name="mic" size={26} stroke="#FFFFFF" />
		</span>
		<span style="margin-top:2px;">Hỏi AI</span>
	</button>
	<button
		type="button"
		class="ng-btn"
		aria-label="Hồ sơ sản xuất"
		onclick={() => go('/farm')}
		style="display:flex;flex-direction:column;align-items:center;gap:4px;width:110px;font-size:13px;font-weight:500;{active ===
		'farm'
			? 'color:rgb(63,125,58);'
			: 'color:rgb(74,92,71);'}"
	>
		<NgIcon
			name="folder"
			size={26}
			stroke={active === 'farm' ? '#3F7D3A' : '#4A5C47'}
		/>
		Hồ sơ sản xuất
	</button>
</div>
