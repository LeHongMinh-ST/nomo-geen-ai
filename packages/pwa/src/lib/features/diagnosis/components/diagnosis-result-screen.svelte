<script lang="ts">
	import { createQuery, useQueryClient } from '@tanstack/svelte-query';
	import { onDestroy, untrack } from 'svelte';
	import { BasicInput } from '#lib/components';
	import StatusEdge from '#lib/components/StatusEdge.svelte';
	import { createReadAloud } from '#lib/features/assistant';
	import { authState } from '#lib/features/auth';
	import { api, apiErrorMessage } from '#lib/kernel/api';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { diagnosisCopy, diagnosisFieldCopy } from '../constants';
	import {
		confidencePercent,
		diagnosisFieldForDomain,
		diagnosisProcessingMessage,
		diagnosisResultFromCase,
		diagnosisSpeechText,
		failureMessageForCase,
		qualityFlagLabels,
		retakeViewForCase,
		sortedCandidates,
	} from '../model';
	import {
		diagnosisCaseQueryOptions,
		diagnosisMediaSignedUrlQueryOptions,
		diagnosisQueryKeys,
	} from '../queries';
	import DiagnosisObservation from './diagnosis-observation.svelte';
	import DiagnosisWebSuggestion from './diagnosis-web-suggestion.svelte';

	interface Props {
		pollIntervalMs?: number;
	}

	let { pollIntervalMs = 1000 }: Props = $props();

	const caseId = page.url.searchParams.get('case')?.trim() ?? '';
	const householdId = $derived(authState.session?.household.householdId ?? null);
	const queryClient = useQueryClient();
	const caseQuery = createQuery(() =>
		diagnosisCaseQueryOptions(householdId, caseId, pollIntervalMs),
	);
	const mediaId = $derived(caseQuery.data?.mediaIds[0] ?? '');
	const mediaQuery = createQuery(() => diagnosisMediaSignedUrlQueryOptions(householdId, mediaId));
	const mediaUrl = $derived(mediaQuery.data?.url ?? '');

	const readAloud = createReadAloud(() => api);
	const speaking = $derived(readAloud.speaking());
	let followUp = $state('');
	let selectedCandidateId = $state('');
	let saving = $state(false);
	let saveError = $state('');
	let saved = $state(false);
	let savePromptDismissed = $state(false);
	const isSaved = $derived(saved || Boolean(caseQuery.data?.selectedCandidateId));

	const currentCase = $derived(caseQuery.data ?? null);
	const currentStatus = $derived((currentCase?.status ?? '').toUpperCase());
	const candidates = $derived(currentCase ? sortedCandidates(currentCase) : []);
	const resultVm = $derived(currentCase ? diagnosisResultFromCase(currentCase) : null);
	const topCandidate = $derived(candidates[0] ?? null);
	const effectiveSelectedId = $derived(
		selectedCandidateId || currentCase?.selectedCandidateId || topCandidate?.candidateId || '',
	);
	const isCompleted = $derived(currentStatus === 'COMPLETED');
	const speech = $derived(currentCase ? diagnosisSpeechText(currentCase) : '');
	const isRetake = $derived(currentStatus === 'NEEDS_RETAKE');
	const isFailed = $derived(currentStatus === 'FAILED');
	const isPending = $derived(!currentCase || (!isCompleted && !isRetake && !isFailed));
	const analysisCopy = $derived(
		currentCase ? diagnosisProcessingMessage(currentStatus) : diagnosisCopy.processing.loadingCase,
	);
	const retakeFlags = $derived(currentCase ? qualityFlagLabels(currentCase.quality) : []);
	const retake = $derived(currentCase && isRetake ? retakeViewForCase(currentCase) : null);
	const failedDetail = $derived(currentCase ? failureMessageForCase(currentCase) : '');
	const disclaimer = $derived(
		resultVm?.disclaimer ||
			currentCase?.disclaimer ||
			'Kết quả từ AI mang tính tham khảo. Đọc kỹ nhãn thuốc trước khi dùng.',
	);
	const errorText = $derived(
		caseQuery.isError ? apiErrorMessage(caseQuery.error) : !caseId ? 'Thiếu mã ca chẩn đoán.' : '',
	);
	const contextLine = $derived.by(() => {
		if (!currentCase) return '';
		const symptoms = resultVm?.symptoms ?? [];
		if (symptoms.length > 0) return symptoms.join(' · ');
		const parts = [currentCase.speciesId, currentCase.unitId].filter(Boolean);
		if (parts.length > 0) return parts.join(' · ');
		const field = diagnosisFieldForDomain(currentCase.subjectDomain);
		return field ? diagnosisFieldCopy[field].label : '';
	});
	const actionRows = $derived.by((): Array<{
		id: string;
		title: string;
		detail?: string;
		candidateId?: string;
	}> => {
		if (!resultVm) return [];
		if (resultVm.measures.length > 0) {
			return resultVm.measures.map((measure, index) => ({
				id: measure.id ?? `measure-${index}`,
				title: measure.title,
				detail: [measure.detail, measure.productName, measure.dosage]
					.filter(Boolean)
					.join(' · '),
			}));
		}
		return candidates.map((candidate) => ({
			id: candidate.candidateId,
			title: candidate.label || 'Chưa rõ tên',
			detail: `Tin cậy ${confidencePercent(candidate.confidence)}%`,
			candidateId: candidate.candidateId,
		}));
	});

	$effect(() => {
		const text = speech;
		if (!text) return;
		untrack(() => {
			if (authState.session?.household.voiceEnabled !== false) void readAloud.say(caseId, text);
		});
	});

	onDestroy(() => readAloud.stop());

	const farmHref = $derived.by(() => {
		const unitId = currentCase?.unitId;
		return unitId ? `/farm?unitId=${encodeURIComponent(unitId)}#farm-health-heading` : '/farm';
	});

	async function selectCandidate(): Promise<void> {
		const candidateId = effectiveSelectedId;
		if (!currentCase || !candidateId || saving || saved) return;
		if (currentCase.selectedCandidateId === candidateId) {
			saved = true;
			return;
		}
		saving = true;
		saveError = '';
		try {
			const updated = await api.selectDiagnosisCandidate(currentCase.caseId, candidateId);
			queryClient.setQueryData(
				diagnosisQueryKeys.case(householdId, updated.caseId),
				updated,
			);
			saved = true;
		} catch (error) {
			saveError = apiErrorMessage(error);
		} finally {
			saving = false;
		}
	}

	function submitFollowUp(event: SubmitEvent): void {
		event.preventDefault();
		const question = followUp.trim();
		const base = question ? `/voice?q=${encodeURIComponent(question)}&stage=answer` : '/voice';
		void goto(base);
	}
</script>

<svelte:head>
	<title>NomoGreen AI - Kết quả quét</title>
</svelte:head>

<div class:ng-paused={!speaking} class="ng-frame" style="background:#FFFFFF;">
	<StatusEdge color="#1C2A20" />
	<main
		class="ng-scroll"
		style="position:absolute;left:0;right:0;top:0;bottom:104px;overflow-y:auto;scrollbar-width:none;box-sizing:border-box;"
	>
		<div style="position:relative;height:320px;">
			{#if mediaUrl}
				<img
					src={mediaUrl}
					alt="Ảnh đã tải lên để chẩn đoán"
					style="width:100%;height:100%;object-fit:cover;display:block;"
				/>
			{:else}
				<img
					src="/mock-photos/leaf.jpg"
					alt={mediaQuery.isError ? 'Không tải được ảnh chẩn đoán' : 'Đang tải ảnh chẩn đoán'}
					style="width:100%;height:100%;object-fit:cover;display:block;"
				/>
			{/if}
			<div
				style="position:absolute;inset:0;background:linear-gradient(180deg, rgba(0,0,0,0.25) 0%, rgba(0,0,0,0) 35%);"
			></div>
			<div
				style="position:absolute;left:0;right:0;bottom:-20px;display:flex;justify-content:center;"
			>
				<span
					style="height:40px;padding:0 6px 0 14px;border-radius:999px;background:#FFFFFF;box-shadow:0 4px 14px rgba(16,38,26,0.12);display:inline-flex;align-items:center;gap:10px;font-size:14px;font-weight:500;"
				>
					<span
						aria-hidden="true"
						style="display:flex;align-items:center;gap:2px;"
					>
						<span style="width:3px;height:6px;border-radius:2px;background:#2E9E47;"></span>
						<span style="width:3px;height:12px;border-radius:2px;background:#2E9E47;"></span>
						<span style="width:3px;height:16px;border-radius:2px;background:#2E9E47;"></span>
						<span style="width:3px;height:9px;border-radius:2px;background:#2E9E47;"></span>
						<span style="width:3px;height:14px;border-radius:2px;background:#2E9E47;"></span>
						<span style="width:3px;height:7px;border-radius:2px;background:#2E9E47;"></span>
					</span>
					{speaking ? 'AI đang nói' : speech ? 'Nghe kết quả' : 'AI đang phân tích'}
					<button
						type="button"
						class="ng-btn"
						aria-label={speaking ? 'Dừng đọc' : 'Nghe kết quả'}
						disabled={!speech}
						onclick={() => void readAloud.toggle(caseId, speech)}
						style="width:30px;height:30px;border-radius:999px;background:#E4F5E8;display:flex;align-items:center;justify-content:center;flex-shrink:0;"
					>
						{#if speaking}
							<svg
								aria-hidden="true"
								width="14"
								height="14"
								viewBox="0 0 24 24"
								fill="none"
								stroke="#1B7A34"
								stroke-width="2.6"
								stroke-linecap="round"
								stroke-linejoin="round"
							>
								<path d="M9 6v12 M15 6v12"></path>
							</svg>
						{:else}
							<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24">
								<path d="M8 5l11 7-11 7z" fill="#1B7A34"></path>
							</svg>
						{/if}
					</button>
				</span>
			</div>
		</div>

		<section style="padding:36px 20px 20px;">
			{#if errorText}
				<h1 style="margin:0;font-size:24px;line-height:31px;font-weight:600;color:#10261A;">
					Không tải được kết quả chẩn đoán
				</h1>
				<p style="margin:10px 0 0;font-size:15px;line-height:1.45;color:#4A5C47;">{errorText}</p>
				<button
					type="button"
					class="ng-btn"
					onclick={() => void caseQuery.refetch()}
					style="margin-top:14px;height:48px;padding:0 20px;border-radius:999px;background:#1E8B3C;color:#FFFFFF;font-size:17px;font-weight:500;box-shadow:0 4px 12px rgba(30,139,60,0.28);"
				>
					Thử lại
				</button>
			{:else if isPending}
				<div style="font-size:14px;font-weight:700;color:#1B7A34;">Kết quả chẩn đoán</div>
				<h1 style="margin:10px 0 0;font-size:24px;line-height:31px;font-weight:600;color:#10261A;">
					Đang phân tích ảnh…
				</h1>
				<p style="margin:10px 0 0;font-size:15px;line-height:1.45;color:#4A5C47;">{analysisCopy}</p>
			{:else if retake}
				<div style="font-size:14px;font-weight:700;color:#7A5200;">Kết quả chẩn đoán</div>
				<h1 style="margin:10px 0 0;font-size:24px;line-height:31px;font-weight:600;color:#10261A;">
					{retake.title}
				</h1>
				<p style="margin:10px 0 0;font-size:15px;line-height:1.45;color:#4A5C47;">
					{retake.guidance}
				</p>
				{#if retake.observation}
					<div class="mt-3">
						<DiagnosisObservation observation={retake.observation} />
					</div>
				{/if}
				{#if retake.webSuggestion}
					<div class="mt-3">
						<DiagnosisWebSuggestion suggestion={retake.webSuggestion} />
					</div>
				{/if}
				{#if retakeFlags.length > 0}
					<div style="margin-top:10px;display:flex;flex-wrap:wrap;gap:6px;">
						{#each retakeFlags as flag (flag)}
							<span
								style="border-radius:14px;background:#FFF4DC;padding:4px 10px;font-size:13px;font-weight:600;color:#7A5200;"
								>{flag}</span
							>
						{/each}
					</div>
				{/if}
				<button
					type="button"
					class="ng-btn"
					onclick={() => void goto('/capture')}
					style="margin-top:14px;height:48px;padding:0 20px;border-radius:999px;background:#1E8B3C;color:#FFFFFF;font-size:17px;font-weight:500;box-shadow:0 4px 12px rgba(30,139,60,0.28);"
				>
					{retake.button}
				</button>
			{:else if isFailed}
				<div style="font-size:14px;font-weight:700;color:#B42828;">Kết quả chẩn đoán</div>
				<h1 style="margin:10px 0 0;font-size:24px;line-height:31px;font-weight:600;color:#10261A;">
					Chưa phân tích được ảnh
				</h1>
				<p style="margin:10px 0 0;font-size:15px;line-height:1.45;color:#4A5C47;">
					{failedDetail}
				</p>
				<button
					type="button"
					class="ng-btn"
					onclick={() => void goto('/capture')}
					style="margin-top:14px;height:48px;padding:0 20px;border-radius:999px;background:#1E8B3C;color:#FFFFFF;font-size:17px;font-weight:500;box-shadow:0 4px 12px rgba(30,139,60,0.28);"
				>
					Chụp ảnh mới
				</button>
			{:else if !resultVm || candidates.length === 0}
				<div style="font-size:14px;font-weight:700;color:#1B7A34;">Kết quả chẩn đoán</div>
				<h1 style="margin:10px 0 0;font-size:24px;line-height:31px;font-weight:600;color:#10261A;">
					{diagnosisCopy.completedEmpty.title}
				</h1>
				<p style="margin:10px 0 0;font-size:15px;line-height:1.45;color:#4A5C47;">
					{diagnosisCopy.completedEmpty.description}
				</p>
			{:else}
				<div style="display:flex;align-items:center;gap:8px;">
					<span
						style="height:26px;padding:0 10px;border-radius:999px;background:#FFF4DC;color:#7A5200;font-size:13px;font-weight:600;display:flex;align-items:center;white-space:nowrap;"
					>
						Nghi {resultVm.name} · {resultVm.confidence}%
					</span>
					{#if contextLine}
						<span style="font-size:13px;color:#5F6F66;">{contextLine}</span>
					{/if}
				</div>
				<h1 style="margin:10px 0 0;font-size:24px;line-height:31px;font-weight:600;color:#10261A;">
					{resultVm.name}
				</h1>
				<h2 style="margin:16px 0 8px;font-size:17px;font-weight:600;color:#10261A;">
					Cách xử lý ngay
				</h2>
				{#each actionRows as row, index (row.id)}
					{@const selected = row.candidateId
						? effectiveSelectedId === row.candidateId
						: index === 0}
					<button
						type="button"
						class="ng-btn"
						aria-pressed={row.candidateId ? selected : undefined}
						onclick={() => {
							if (!row.candidateId) return;
							selectedCandidateId = row.candidateId;
							saved = false;
							saveError = '';
						}}
						style="width:100%;box-sizing:border-box;display:flex;gap:12px;padding:10px 12px;border-radius:16px;text-align:left;align-items:flex-start;{selected
							? 'background:#F3FAF4;'
							: 'background:transparent;'}"
					>
						<span
							style="width:28px;height:28px;border-radius:999px;{selected
								? 'background:#1E8B3C;color:#FFFFFF;'
								: 'background:#E4F5E8;color:#1B7A34;'}font-size:14px;font-weight:700;display:flex;align-items:center;justify-content:center;flex-shrink:0;"
						>
							{index + 1}
						</span>
						<span style="flex:1;min-width:0;display:block;">
							<span style="display:block;font-size:16px;line-height:23px;color:#10261A;">
								{row.title}
							</span>
							{#if row.detail}
								<span style="display:block;margin-top:2px;font-size:13px;line-height:1.4;color:#5F6F66;">
									{row.detail}
								</span>
							{/if}
						</span>
					</button>
				{/each}

				{#if !savePromptDismissed || isSaved}
					<div
						style="margin-top:14px;padding:14px;border-radius:18px;border:1.5px solid #BFE3C8;background:#FFFFFF;box-sizing:border-box;"
					>
						<span
							style="display:flex;gap:8px;align-items:flex-start;font-size:16px;line-height:23px;color:#10261A;"
						>
							<svg
								aria-hidden="true"
								width="20"
								height="20"
								viewBox="0 0 24 24"
								fill="none"
								stroke="#1B7A34"
								stroke-width="1.8"
								stroke-linecap="round"
								stroke-linejoin="round"
								style="flex:0 0 auto;"
							>
								<path
									d="M12 3l1.8 4.6L18.5 9l-4.7 1.6L12 15l-1.8-4.4L5.5 9l4.7-1.4z M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"
								></path>
							</svg>
							<span style="flex:1;">
								{#if isSaved}
									Đã lưu kết quả vào Hồ sơ vườn.
								{:else}
									Lưu kết quả này vào Hồ sơ vườn?
								{/if}
							</span>
						</span>
						{#if saveError}
							<span
								role="alert"
								style="display:block;margin-top:6px;font-size:14px;line-height:1.4;color:#B42828;"
							>
								{saveError}
							</span>
						{/if}
						<div style="margin-top:12px;display:flex;gap:10px;">
							{#if isSaved}
								<span style="flex:1.4;">
									<button
										type="button"
										class="ng-btn"
										onclick={() => void goto(farmHref)}
										style="width:100%;height:48px;border-radius:999px;background:#1E8B3C;color:#FFFFFF;font-weight:500;box-shadow:0 4px 12px rgba(30,139,60,0.28);font-size:17px;display:flex;align-items:center;justify-content:center;gap:8px;box-sizing:border-box;"
									>
										<svg
											aria-hidden="true"
											width="20"
											height="20"
											viewBox="0 0 24 24"
											fill="none"
											stroke="#FFFFFF"
											stroke-width="2"
											stroke-linecap="round"
											stroke-linejoin="round"
										>
											<path
												d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z M17 21v-8H7v8 M7 3v5h8"
											></path>
										</svg>
										Xem Hồ sơ sản xuất
									</button>
								</span>
							{:else}
								<span style="flex:1;">
									<button
										type="button"
										class="ng-btn"
										onclick={() => (savePromptDismissed = true)}
										style="width:100%;height:48px;border-radius:999px;background:#FFFFFF;color:#10261A;border:1px solid #DCE6DF;font-size:17px;display:flex;align-items:center;justify-content:center;gap:8px;box-sizing:border-box;"
									>
										Để sau
									</button>
								</span>
								<span style="flex:1.4;">
									<button
										type="button"
										class="ng-btn"
										disabled={saving}
										onclick={() => void selectCandidate()}
										style="width:100%;height:48px;border-radius:999px;background:#1E8B3C;color:#FFFFFF;font-weight:500;box-shadow:0 4px 12px rgba(30,139,60,0.28);font-size:17px;display:flex;align-items:center;justify-content:center;gap:8px;box-sizing:border-box;"
									>
										<svg
											aria-hidden="true"
											width="20"
											height="20"
											viewBox="0 0 24 24"
											fill="none"
											stroke="#FFFFFF"
											stroke-width="2"
											stroke-linecap="round"
											stroke-linejoin="round"
										>
											<path
												d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z M17 21v-8H7v8 M7 3v5h8"
											></path>
										</svg>
										{saving ? 'Đang lưu…' : 'Lưu vào hồ sơ'}
									</button>
								</span>
							{/if}
						</div>
					</div>
				{/if}

				<p style="margin:14px 0 0;font-size:13px;line-height:19px;color:#5F6F66;">{disclaimer}</p>
			{/if}
		</section>
	</main>

	<div
		style="position:absolute;left:14px;right:14px;top:48px;display:flex;justify-content:space-between;z-index:6;"
	>
		<button
			type="button"
			class="ng-btn"
			onclick={() => void goto('/home')}
			style="height:42px;padding:0 14px 0 10px;border-radius:999px;background:rgba(255,255,255,0.94);color:#10261A;font-size:15px;font-weight:500;display:flex;align-items:center;gap:6px;white-space:nowrap;"
		>
			<svg
				aria-hidden="true"
				width="18"
				height="18"
				viewBox="0 0 24 24"
				fill="none"
				stroke="#1B7A34"
				stroke-width="1.9"
				stroke-linecap="round"
				stroke-linejoin="round"
			>
				<path d="M3 11 12 3l9 8 M5 10v10h14V10"></path>
			</svg>
			Trang chủ
		</button>
		<button
			type="button"
			class="ng-btn"
			onclick={() => void goto('/farm')}
			style="height:42px;padding:0 10px 0 14px;border-radius:999px;background:rgba(255,255,255,0.94);color:#10261A;font-size:15px;font-weight:500;display:flex;align-items:center;gap:4px;white-space:nowrap;"
		>
			Hồ sơ vườn
			<svg
				aria-hidden="true"
				width="16"
				height="16"
				viewBox="0 0 24 24"
				fill="none"
				stroke="#1B7A34"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
			>
				<path d="M9 18l6-6-6-6"></path>
			</svg>
		</button>
	</div>

	<form
		onsubmit={submitFollowUp}
		style="position:absolute;left:0;right:0;bottom:0;z-index:5;margin:0;padding:10px 14px 28px;background:#FFFFFF;box-shadow:0 -1px 0 #EEF3EF;display:flex;align-items:center;gap:8px;box-sizing:border-box;"
	>
		<button
			type="button"
			class="ng-btn"
			aria-label="Chụp ảnh khác"
			onclick={() => void goto('/capture')}
			style="flex:0 0 auto;width:48px;height:48px;border-radius:999px;background:#FFFFFF;box-shadow:inset 0 0 0 1.5px #DCEBE0;display:flex;align-items:center;justify-content:center;"
		>
			<svg
				aria-hidden="true"
				width="22"
				height="22"
				viewBox="0 0 24 24"
				fill="none"
				stroke="#1B7A34"
				stroke-width="1.8"
				stroke-linecap="round"
				stroke-linejoin="round"
			>
				<path
					d="M3 7V5a2 2 0 0 1 2-2h2 M17 3h2a2 2 0 0 1 2 2v2 M21 17v2a2 2 0 0 1-2 2h-2 M7 21H5a2 2 0 0 1-2-2v-2"
				></path>
			</svg>
		</button>
		<div
			style="flex:1;height:48px;border-radius:999px;background:#F6F9F7;display:flex;align-items:center;padding:0 16px;box-sizing:border-box;min-width:0;"
		>
			<BasicInput
				bind:value={followUp}
				aria-label="Hỏi thêm về kết quả này"
				placeholder="Hỏi thêm về kết quả này…"
				style="font-size:15px;"
			/>
		</div>
		<button
			type="submit"
			class="ng-btn"
			aria-label="Hỏi bằng giọng nói"
			style="flex:0 0 auto;width:54px;height:54px;border-radius:999px;background:#1E8B3C;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(30,139,60,0.3);"
		>
			<svg
				aria-hidden="true"
				width="24"
				height="24"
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
		</button>
	</form>
</div>
