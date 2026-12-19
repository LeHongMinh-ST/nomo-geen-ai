<script lang="ts">
	import { goto } from '$app/navigation';
	import NgIcon from './NgIcon.svelte';

	interface Props {
		active?: 'home' | 'profile';
	}

	let { active = 'home' }: Props = $props();

	function go(path: string): void {
		void goto(path);
	}
</script>

<div
	style="position:absolute;left:0;right:0;bottom:0;height:84px;box-sizing:border-box;background:rgb(255,255,255);box-shadow:rgba(30,60,30,0.06) 0 -4px 16px;display:flex;align-items:flex-start;justify-content:space-around;padding:12px 40px 0;"
>
	<button
		type="button"
		class="ng-btn"
		aria-label="Trang chủ"
		onclick={() => go('/home')}
		style="display:flex;flex-direction:column;align-items:center;gap:4px;width:110px;font-size:14px;{active ===
		'home'
			? 'color:rgb(63,125,58);font-weight:700;'
			: 'color:rgb(74,92,71);font-weight:600;'}"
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
		style="width:110px;display:flex;flex-direction:column;align-items:center;gap:4px;font-size:14px;font-weight:700;color:rgb(63,125,58);position:relative;top:-24px;"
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
		aria-label="Hồ sơ vườn"
		onclick={() => go('/profile')}
		style="display:flex;flex-direction:column;align-items:center;gap:4px;width:110px;font-size:14px;{active ===
		'profile'
			? 'color:rgb(63,125,58);font-weight:700;'
			: 'color:rgb(74,92,71);font-weight:600;'}"
	>
		<NgIcon
			name="folder"
			size={26}
			stroke={active === 'profile' ? '#3F7D3A' : '#4A5C47'}
		/>
		Hồ sơ vườn
	</button>
</div>
