<script lang="ts">
	import { navigatePrimaryPage } from '#lib/kernel/navigation/app-navigation';

	interface Props {
		active?: 'home' | 'profile';
	}

	let { active = 'home' }: Props = $props();

	function go(path: string): void {
		navigatePrimaryPage(path);
	}
</script>

<nav
	class="ng-bottom-nav"
	aria-label="Điều hướng chính"
	style="height:calc(92px + env(safe-area-inset-bottom, 0px));padding:6px 12px env(safe-area-inset-bottom, 0px);box-shadow:0 -1px 0 #EEF3EF, 0 -8px 24px rgba(16,38,26,0.06);"
>
	<button
		type="button"
		class="ng-btn"
		aria-label="Trang chủ"
		aria-current={active === 'home' ? 'page' : undefined}
		onclick={() => go('/home')}
		style="flex:1;min-height:64px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;font-size:13px;font-weight:{active ===
		'home'
			? '600'
			: '400'};color:{active === 'home' ? '#1B7A34' : '#5F6F66'};"
	>
		<svg
			aria-hidden="true"
			width="28"
			height="28"
			viewBox="0 0 32 32"
			fill="none"
			stroke={active === 'home' ? '#1B7A34' : '#5F6F66'}
			stroke-width="1.9"
			stroke-linecap="round"
			stroke-linejoin="round"
		>
			<path d="M5 14v12h22V14 M3 15 16 4l13 11 M13 26v-7h6v7"></path>
		</svg>
		Trang chủ
	</button>
	<button
		type="button"
		class="ng-btn"
		aria-label="Hỏi AI"
		onclick={() => go('/voice')}
		style="flex:1.2;display:flex;flex-direction:column;align-items:center;gap:4px;margin-top:-30px;font-size:13px;font-weight:500;color:#1B7A34;"
	>
		<span
			style="width:66px;height:66px;border-radius:999px;background:#1E8B3C;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 6px #FFFFFF, 0 8px 18px rgba(30,139,60,0.35);"
		>
			<svg
				aria-hidden="true"
				width="30"
				height="30"
				viewBox="0 0 24 24"
				fill="none"
				stroke="#FFFFFF"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
			>
				<path
					d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z M19 11a7 7 0 0 1-14 0 M12 18v3"
				></path>
			</svg>
		</span>
		Hỏi AI
	</button>
	<button
		type="button"
		class="ng-btn"
		aria-label="Hồ sơ vườn"
		aria-current={active === 'profile' ? 'page' : undefined}
		onclick={() => go('/farm')}
		style="flex:1;min-height:64px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;font-size:13px;font-weight:{active ===
		'profile'
			? '600'
			: '400'};color:{active === 'profile' ? '#1B7A34' : '#5F6F66'};"
	>
		<svg
			aria-hidden="true"
			width="28"
			height="28"
			viewBox="0 0 32 32"
			fill="none"
			stroke={active === 'profile' ? '#1B7A34' : '#5F6F66'}
			stroke-width="1.9"
			stroke-linecap="round"
			stroke-linejoin="round"
		>
			<path
				d="M5 8a2 2 0 0 1 2-2h6l2.5 3H25a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z M11 17h10 M11 21h6"
			></path>
		</svg>
		Hồ sơ vườn
	</button>
</nav>
