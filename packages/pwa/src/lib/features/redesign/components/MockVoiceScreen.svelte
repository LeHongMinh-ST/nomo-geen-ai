<script lang="ts">
	import { MockInput } from '#lib/components';
	import { goBack } from '#lib/kernel/navigation/app-navigation';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import NgIcon from './NgIcon.svelte';

	const defaultQuestion = 'Bón gì cho cải để không bị đốm lá nữa';
	const initialQuery = page.url.searchParams.get('q')?.trim();
	const wantsAnswer =
		page.url.pathname === '/answer' || page.url.searchParams.get('stage') === 'answer';

	let stage = $state<'listening' | 'answer'>(wantsAnswer ? 'answer' : 'listening');
	let question = $state(initialQuery || defaultQuestion);
	let draft = $state(initialQuery || defaultQuestion);
	let editing = $state(false);
	let followUp = $state('');
	let speaking = $state(true);
	let saved = $state(false);

	const answerQuestion = $derived(
		question.trim().endsWith('?') ? question.trim() : `${question.trim()}?`,
	);

	function startTyping(): void {
		draft = question;
		editing = true;
	}

	function submitQuestion(): void {
		const next = (editing ? draft : question).trim() || defaultQuestion;
		question = next;
		editing = false;
		speaking = true;
		stage = 'answer';
	}

	function askFollowUp(event: SubmitEvent): void {
		event.preventDefault();
		const next = followUp.trim();
		if (next) question = next;
		followUp = '';
		editing = false;
		speaking = true;
		stage = 'listening';
	}

	function replay(): void {
		speaking = false;
		queueMicrotask(() => {
			speaking = true;
		});
	}
</script>

<svelte:head>
	<title>NomoGreen AI - {stage === 'answer' ? 'AI trả lời' : 'Đang nghe câu hỏi'}</title>
</svelte:head>

{#if stage === 'listening'}
	<div
		class="ng-frame"
		style="background:linear-gradient(rgb(244,248,241) 0%,rgb(230,240,226) 100%);"
	>
		<button
			type="button"
			class="ng-btn"
			aria-label="Quay lại"
			onclick={() => goBack('/home')}
			style="position:absolute;left:16px;top:52px;width:44px;height:44px;border-radius:50%;background:rgb(255,255,255);box-shadow:rgba(30,60,30,0.08) 0 2px 8px;display:flex;align-items:center;justify-content:center;"
		>
			<NgIcon name="chevron-left" size={22} stroke="#33432F" strokeWidth={2.2} />
		</button>

		<div
			style="position:absolute;left:0;right:0;top:104px;height:40px;display:flex;align-items:center;justify-content:center;"
		>
			<svg width="244" height="39" viewBox="0 0 300 48" aria-label="NomoGreen AI" role="img">
				<circle cx="24" cy="24" r="22" fill="#6AAE4F" />
				<path d="M16 34V14h5l6 12V14h5v20h-5l-6-12v12z" fill="#FFFFFF" />
				<text x="56" y="34" font-family="Be Vietnam Pro, sans-serif" font-size="27" font-weight="800"
					><tspan fill="#2F5FA8">NOMO</tspan><tspan fill="#6AAE4F">GREEN</tspan><tspan
						fill="#33432F"
						font-size="20"
						dx="6">AI</tspan
					></text
				>
			</svg>
		</div>

		<div
			class="ng-listen-rings"
			style="position:absolute;left:75px;top:172px;width:240px;height:240px;"
		>
			<div
				class="ng-ring"
				style="position:absolute;inset:0;border-radius:50%;border:2px solid rgba(125,178,116,0.4);"
			></div>
			<div
				class="ng-ring"
				style="position:absolute;inset:0;border-radius:50%;border:2px solid rgba(125,178,116,0.4);"
			></div>
			<div
				class="ng-ring"
				style="position:absolute;inset:0;border-radius:50%;border:2px solid rgba(125,178,116,0.4);"
			></div>
		</div>
		<div
			style="position:absolute;left:131px;top:228px;width:128px;height:128px;border-radius:50%;background:radial-gradient(circle at 35% 30%,rgb(211,235,203),rgb(141,190,132));box-shadow:rgba(90,140,85,0.25) 0 16px 40px;display:flex;align-items:center;justify-content:center;"
		>
			<NgIcon name="mic" size={46} stroke="#FFFFFF" />
		</div>

		<div
			class="ng-listen-bars"
			style="position:absolute;left:0;right:0;top:368px;height:40px;display:flex;align-items:center;justify-content:center;gap:6px;"
		>
			<svg width="130" height="40" viewBox="0 0 130 40" aria-hidden="true">
				<rect class="ng-bar" x="0" y="14" width="6" height="12" rx="3" fill="#7DB274" />
				<rect class="ng-bar" x="14" y="8" width="6" height="24" rx="3" fill="#7DB274" />
				<rect class="ng-bar" x="28" y="4" width="6" height="32" rx="3" fill="#7DB274" />
				<rect class="ng-bar" x="42" y="10" width="6" height="20" rx="3" fill="#7DB274" />
				<rect class="ng-bar" x="56" y="2" width="6" height="36" rx="3" fill="#7DB274" />
				<rect class="ng-bar" x="70" y="8" width="6" height="24" rx="3" fill="#7DB274" />
				<rect class="ng-bar" x="84" y="4" width="6" height="32" rx="3" fill="#7DB274" />
				<rect class="ng-bar" x="98" y="12" width="6" height="16" rx="3" fill="#7DB274" />
				<rect class="ng-bar" x="112" y="14" width="6" height="12" rx="3" fill="#7DB274" />
			</svg>
		</div>

		<div
			style="position:absolute;left:20px;right:20px;top:432px;box-sizing:border-box;padding:18px;border-radius:22px;background:rgb(255,255,255);border:1px solid rgb(227,236,223);box-shadow:rgba(30,60,30,0.06) 0 6px 20px;"
		>
			<div style="font-size:15px;font-weight:600;color:rgb(74,92,71);">Bạn đang nói</div>
			{#if editing}
				<MockInput
					bind:value={draft}
					aria-label="Câu hỏi đang nói"
					style="margin-top:8px;font-size:19px;font-weight:700;line-height:1.4;"
				/>
			{:else}
				<div style="margin-top:8px;font-size:19px;font-weight:700;line-height:1.4;">
					{question}<span class="ng-cursor"></span>
				</div>
			{/if}
		</div>

		<div
			style="position:absolute;left:0;right:0;top:584px;text-align:center;font-size:15px;color:rgb(74,92,71);"
		>
			Ngừng nói 2 giây để AI trả lời
		</div>

		<div
			style="position:absolute;left:0;right:0;top:640px;display:flex;align-items:center;justify-content:space-around;padding:0 52px;box-sizing:border-box;"
		>
			<button
				type="button"
				class="ng-btn"
				aria-label="Huỷ"
				onclick={() => void goto('/home')}
				style="width:56px;height:56px;border-radius:50%;background:rgb(255,255,255);box-shadow:rgba(30,60,30,0.08) 0 2px 8px;display:flex;align-items:center;justify-content:center;"
			>
				<NgIcon name="x" size={22} stroke="#33432F" strokeWidth={2.2} />
			</button>
			<button
				type="button"
				class="ng-btn"
				aria-label="Dừng và gửi"
				onclick={submitQuestion}
				style="width:80px;height:80px;box-sizing:border-box;border-radius:50%;border:4px solid rgb(169,211,160);background:rgb(255,255,255);display:flex;align-items:center;justify-content:center;"
			>
				<span style="width:26px;height:26px;border-radius:8px;background:rgb(63,125,58);"></span>
			</button>
			<button
				type="button"
				class="ng-btn"
				aria-label="Gõ câu hỏi"
				onclick={startTyping}
				style="width:56px;height:56px;border-radius:50%;background:rgb(255,255,255);box-shadow:rgba(30,60,30,0.08) 0 2px 8px;display:flex;align-items:center;justify-content:center;"
			>
				<NgIcon name="keyboard" size={24} stroke="#33432F" />
			</button>
		</div>
		<div
			style="position:absolute;left:0;right:0;top:730px;display:flex;align-items:flex-start;justify-content:space-around;padding:0 36px;box-sizing:border-box;font-size:15px;font-weight:600;color:rgb(74,92,71);"
		>
			<div style="width:90px;text-align:center;">Huỷ</div>
			<div style="width:90px;text-align:center;">Gửi</div>
			<div style="width:90px;text-align:center;">Gõ</div>
		</div>
	</div>
{:else}
	<div
		class:ng-paused={!speaking}
		class="ng-frame"
		style="background:linear-gradient(rgb(244,248,241) 0%,rgb(230,240,226) 100%);"
	>
		<button
			type="button"
			class="ng-btn"
			onclick={() => void goto('/home')}
			style="position:absolute;left:16px;top:52px;height:44px;box-sizing:border-box;padding:0 16px 0 12px;border-radius:22px;background:rgb(255,255,255);display:flex;align-items:center;gap:6px;font-size:15px;font-weight:700;color:rgb(31,42,31);box-shadow:rgba(0,0,0,0.08) 0 4px 12px;white-space:nowrap;"
		>
			<NgIcon name="home" size={20} stroke="#3F7D3A" strokeWidth={2.2} />
			Trang chủ
		</button>
		<button
			type="button"
			class="ng-btn"
			onclick={() => void goto('/profile')}
			style="position:absolute;right:16px;top:52px;height:44px;box-sizing:border-box;padding:0 12px 0 16px;border-radius:22px;background:rgb(255,255,255);display:flex;align-items:center;gap:6px;font-size:15px;font-weight:700;color:rgb(31,42,31);box-shadow:rgba(0,0,0,0.08) 0 4px 12px;white-space:nowrap;"
		>
			Hồ sơ vườn
			<NgIcon name="chevron-right" size={18} stroke="#3F7D3A" strokeWidth={2.2} />
		</button>

		<div
			style="position:absolute;right:20px;top:116px;max-width:290px;box-sizing:border-box;padding:12px 16px;border-radius:20px 20px 6px;background:rgb(63,125,58);color:rgb(255,255,255);font-size:16px;font-weight:600;line-height:1.45;"
		>
			<div style="font-size:15px;font-weight:500;opacity:0.85;margin-bottom:2px;">
				Bạn vừa nói · 0:04
			</div>
			{answerQuestion}
		</div>

		<div
			style="position:absolute;left:50%;transform:translateX(-50%);top:212px;height:48px;box-sizing:border-box;padding:0 8px;border-radius:24px;background:rgb(255,255,255);box-shadow:rgba(30,60,30,0.12) 0 8px 24px;display:flex;align-items:center;gap:10px;white-space:nowrap;"
		>
			<div style="position:relative;width:30px;height:30px;flex:0 0 auto;">
				<div
					class="ng-ring"
					style="position:absolute;inset:0;border-radius:50%;background:rgba(63,125,58,0.35);"
				></div>
				<div
					style="position:absolute;inset:7px;border-radius:50%;background:linear-gradient(135deg,rgb(124,196,122),rgb(63,125,58));"
				></div>
			</div>
			<div style="font-size:15px;font-weight:600;color:rgb(51,67,47);">AI đang đọc</div>
			<svg width="28" height="14" viewBox="0 0 28 14" aria-hidden="true">
				<rect class="ng-bar" x="0" y="3" width="3" height="8" rx="1.5" fill="#3F7D3A" opacity="0.85"
				></rect>
				<rect class="ng-bar" x="6" y="1" width="3" height="12" rx="1.5" fill="#3F7D3A" opacity="0.85"
				></rect>
				<rect
					class="ng-bar"
					x="12"
					y="0"
					width="3"
					height="14"
					rx="1.5"
					fill="#3F7D3A"
					opacity="0.85"
				></rect>
				<rect
					class="ng-bar"
					x="18"
					y="2"
					width="3"
					height="10"
					rx="1.5"
					fill="#3F7D3A"
					opacity="0.85"
				></rect>
				<rect
					class="ng-bar"
					x="24"
					y="4"
					width="3"
					height="6"
					rx="1.5"
					fill="#3F7D3A"
					opacity="0.85"
				></rect>
			</svg>
			<button
				type="button"
				class="ng-btn"
				aria-label={speaking ? 'Tạm dừng đọc' : 'Tiếp tục đọc'}
				aria-pressed={!speaking}
				onclick={() => (speaking = !speaking)}
				style="width:32px;height:32px;box-sizing:border-box;border-radius:50%;background:rgb(238,247,232);display:flex;align-items:center;justify-content:center;flex:none;"
			>
				{#if speaking}
					<NgIcon name="pause" size={12} fill="#3F7D3A" />
				{:else}
					<NgIcon name="play" size={12} fill="#3F7D3A" />
				{/if}
			</button>
		</div>

		<div
			style="position:absolute;left:20px;right:20px;top:280px;height:350px;box-sizing:border-box;padding:18px;border-radius:20px 20px 20px 6px;background:rgb(255,255,255);border:1px solid rgb(227,236,223);box-shadow:rgba(30,60,30,0.06) 0 6px 20px;overflow:hidden;"
		>
			<div style="display:flex;align-items:center;gap:10px;">
				<div
					style="width:30px;height:30px;border-radius:50%;background:rgb(238,247,232);display:flex;align-items:center;justify-content:center;"
				>
					<NgIcon name="sparkle" size={16} stroke="#3F7D3A" strokeWidth={2.4} />
				</div>
				<div style="font-size:15px;font-weight:700;color:rgb(74,92,71);">NomoGreen AI</div>
			</div>

			<div style="margin-top:12px;font-size:19px;font-weight:800;line-height:1.3;">
				Cải bắp: bón đúng để giảm đốm lá
			</div>

			<div
				style="margin-top:10px;display:flex;flex-direction:column;gap:10px;font-size:16px;line-height:1.5;color:rgb(31,42,31);"
			>
				<div style="display:flex;gap:10px;">
					<span
						style="flex:0 0 auto;width:8px;height:8px;margin-top:9px;border-radius:50%;background:rgb(125,178,116);"
					></span>
					<div>Bón lót phân chuồng đã hoai trước khi trồng.</div>
				</div>
				<div style="display:flex;gap:10px;">
					<span
						style="flex:0 0 auto;width:8px;height:8px;margin-top:9px;border-radius:50%;background:rgb(125,178,116);"
					></span>
					<div>Sau trồng khoảng 2 tuần, bón thúc đạm và kali, không bón quá tay.</div>
				</div>
				<div style="display:flex;gap:10px;">
					<span
						style="flex:0 0 auto;width:8px;height:8px;margin-top:9px;border-radius:50%;background:rgb(125,178,116);"
					></span>
					<div>
						Tránh tưới lên lá, và bổ sung canxi, bo khi cây lên cao<span
							class="ng-cursor"
							style="height:18px;"
						></span>
					</div>
				</div>
			</div>
		</div>

		<div style="position:absolute;left:20px;right:20px;top:644px;display:flex;gap:10px;">
			<button
				type="button"
				class="ng-btn"
				onclick={replay}
				style="height:42px;box-sizing:border-box;padding:0 16px;border-radius:21px;background:rgb(255,255,255);border:1px solid rgb(220,232,212);display:flex;align-items:center;gap:8px;font-size:15px;font-weight:700;color:rgb(63,125,58);"
			>
				<NgIcon name="play" size={16} fill="#3F7D3A" />
				Nghe lại
			</button>
			<button
				type="button"
				class="ng-btn"
				onclick={() => (saved = true)}
				style="height:42px;box-sizing:border-box;padding:0 16px;border-radius:21px;background:rgb(63,125,58);display:flex;align-items:center;gap:8px;font-size:15px;font-weight:700;color:rgb(255,255,255);"
			>
				<NgIcon name="save" size={16} stroke="#FFFFFF" strokeWidth={2.2} />
				{saved ? 'Đã lưu' : 'Lưu'}
			</button>
		</div>

		<form
			onsubmit={askFollowUp}
			style="position:absolute;left:16px;right:16px;top:756px;height:56px;box-sizing:border-box;display:flex;align-items:center;gap:10px;margin:0;"
		>
			<button
				type="button"
				class="ng-btn"
				aria-label="Xem kết quả quét"
				onclick={() => void goto('/diagnosis')}
				style="flex:0 0 auto;width:52px;height:52px;box-sizing:border-box;border-radius:50%;background:rgb(255,255,255);border:1px solid rgb(220,232,212);display:flex;align-items:center;justify-content:center;"
			>
				<NgIcon name="scan-corners" size={22} stroke="#3F7D3A" />
			</button>
			<div
				class="ng-field"
				style="flex:1;height:52px;box-sizing:border-box;border-radius:26px;background:rgb(255,255,255);border:1px solid rgb(220,232,212);display:flex;align-items:center;padding:0 18px;min-width:0;"
			>
				<MockInput
					bind:value={followUp}
					aria-label="Hỏi thêm"
					placeholder="Hỏi thêm…"
					style="font-size:15px;"
				/>
			</div>
			<button
				type="submit"
				class="ng-btn"
				aria-label="Gửi câu hỏi"
				style="flex:0 0 auto;width:52px;height:52px;border-radius:50%;background:rgb(63,125,58);display:flex;align-items:center;justify-content:center;box-shadow:rgba(63,125,58,0.3) 0 6px 14px;"
			>
				<NgIcon name="mic" size={22} stroke="#FFFFFF" />
			</button>
		</form>
	</div>
{/if}
