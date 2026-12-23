<script lang="ts">
	import { onMount } from 'svelte';
	import { NgIcon } from '#lib/components';
	import PullToRefresh from '#lib/components/PullToRefresh.svelte';
	import StatusEdge from '#lib/components/StatusEdge.svelte';
	import { historyItemFromCase } from '#lib/features/diagnosis';
	import { api, apiErrorMessage, type DiagnosisCaseResponse } from '#lib/kernel/api';
	import { goBack } from '#lib/kernel/navigation/app-navigation';
	import { goto } from '$app/navigation';

	type HistoryCategory = 'all' | 'crop' | 'livestock' | 'aquaculture';
	type DomainCategory = Exclude<HistoryCategory, 'all'>;

	interface HistoryItem {
		id: string;
		title: string;
		desc: string;
		category: DomainCategory;
		status: string;
		statusBg: string;
		statusColor: string;
	}

	interface HistoryGroup {
		label: string;
		items: HistoryItem[];
	}

	const categories: Array<{ id: HistoryCategory; label: string }> = [
		{ id: 'all', label: 'Tất cả' },
		{ id: 'crop', label: 'Trồng trọt' },
		{ id: 'livestock', label: 'Chăn nuôi' },
		{ id: 'aquaculture', label: 'Thuỷ sản' },
	];

	const categoryMeta: Record<DomainCategory, { label: string }> = {
		crop: { label: 'Trồng trọt' },
		livestock: { label: 'Chăn nuôi' },
		aquaculture: { label: 'Thuỷ sản' },
	};

	function categoryForDomain(domain: string): DomainCategory {
		const normalized = (domain ?? '').toUpperCase();
		if (normalized === 'LIVESTOCK') return 'livestock';
		if (normalized === 'AQUA' || normalized === 'AQUACULTURE') return 'aquaculture';
		return 'crop';
	}

	function statusStyle(tone: string): { bg: string; color: string } {
		if (tone === 'danger') return { bg: '#FFEBEB', color: '#B42828' };
		if (tone === 'warn' || tone === 'info') {
			return { bg: '#FFF4DC', color: '#7A5200' };
		}
		return { bg: '#E4F5E8', color: '#1B7A34' };
	}

	function dayLabel(createdAt: string): string {
		const date = new Date(createdAt);
		if (Number.isNaN(date.getTime())) return 'Gần đây';
		const today = new Date();
		const dayStart = (value: Date) =>
			new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
		const diffDays = Math.round((dayStart(today) - dayStart(date)) / 86_400_000);
		if (diffDays <= 0) return 'Hôm nay';
		if (diffDays === 1) return 'Hôm qua';
		return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}`;
	}

	let cases = $state<DiagnosisCaseResponse[]>([]);
	let mediaUrls = $state<Record<string, string>>({});
	let loading = $state(true);
	let error = $state('');
	let filter = $state<HistoryCategory>('all');
	let loadSeq = 0;
	let disposed = false;

	async function loadMediaUrls(list: DiagnosisCaseResponse[], seq: number): Promise<void> {
		const entries = await Promise.all(
			list.map(async (diagnosisCase) => {
				const mediaId = diagnosisCase.mediaIds[0];
				if (!mediaId) return [diagnosisCase.caseId, ''] as const;
				try {
					const signed = await api.getMediaSignedUrl(mediaId);
					return [diagnosisCase.caseId, signed.url] as const;
				} catch {
					return [diagnosisCase.caseId, ''] as const;
				}
			}),
		);
		if (disposed || seq !== loadSeq) return;
		mediaUrls = Object.fromEntries(entries.filter(([, url]) => url));
	}

	async function loadHistory(showLoading = true): Promise<void> {
		const seq = ++loadSeq;
		if (showLoading) loading = true;
		error = '';
		try {
			const response = await api.listDiagnosisCases();
			if (disposed || seq !== loadSeq) return;
			cases = response;
			void loadMediaUrls(response, seq);
		} catch (cause) {
			if (!disposed && seq === loadSeq) error = apiErrorMessage(cause);
		} finally {
			if (!disposed && seq === loadSeq) loading = false;
		}
	}

	const refresh = () => loadHistory(false);

	onMount(() => {
		disposed = false;
		void loadHistory();
		return () => {
			disposed = true;
			loadSeq += 1;
		};
	});

	const items = $derived<HistoryItem[]>(
		cases.map((diagnosisCase) => {
			const view = historyItemFromCase(diagnosisCase);
			const category = categoryForDomain(view.subjectDomain);
			const meta = categoryMeta[category];
			const style = statusStyle(view.tone);
			return {
				id: view.caseId,
				title: view.title,
				desc: `${meta.label} · ${view.timeLabel} · ${view.subtitle}`,
				category,
				status: view.statusLabel,
				statusBg: style.bg,
				statusColor: style.color,
			};
		}),
	);

	const visibleGroups = $derived.by<HistoryGroup[]>(() => {
		const filtered = filter === 'all' ? items : items.filter((item) => item.category === filter);
		const groups = new Map<string, HistoryItem[]>();
		for (const item of filtered) {
			const key = dayLabel(
				cases.find((diagnosisCase) => diagnosisCase.caseId === item.id)?.createdAt ?? '',
			);
			const group = groups.get(key) ?? [];
			group.push(item);
			groups.set(key, group);
		}
		return [...groups.entries()].map(([label, groupItems]) => ({
			label,
			items: groupItems,
		}));
	});
</script>

<svelte:head>
	<title>NomoGreen AI - Lịch sử quét</title>
</svelte:head>

<div class="ng-frame" style="background:#F6F9F7;color:#10261A;">
	<StatusEdge color="#F6F9F7" />
	<header
		style="position:absolute;left:0;right:0;top:0;z-index:5;padding:48px 12px 10px;background:#F6F9F7;display:flex;align-items:center;gap:8px;box-sizing:border-box;"
	>
		<button
			type="button"
			class="ng-btn"
			aria-label="Quay lại"
			onclick={() => goBack('/home')}
			style="width:44px;height:44px;border-radius:999px;background:#FFFFFF;box-shadow:0 1px 3px rgba(16,38,26,0.08);display:flex;align-items:center;justify-content:center;flex-shrink:0;"
		>
			<svg
				aria-hidden="true"
				width="22"
				height="22"
				viewBox="0 0 24 24"
				fill="none"
				stroke="#10261A"
				stroke-width="1.85"
				stroke-linecap="round"
				stroke-linejoin="round"
			>
				<path d="M15 18l-6-6 6-6" />
			</svg>
		</button>
		<h1 style="flex:1;margin:0;font-size:21px;line-height:28px;font-weight:600;">Lịch sử quét</h1>
	</header>

	<main
		style="position:absolute;left:0;right:0;top:102px;bottom:0;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:none;padding:4px 16px 30px;box-sizing:border-box;display:flex;flex-direction:column;gap:10px;"
	>
		<PullToRefresh onRefresh={refresh} />
		<div
			style="display:flex;gap:8px;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;margin:0 -16px;padding:0 16px 4px;"
		>
			{#each categories as category (category.id)}
				{@const selected = filter === category.id}
				<button
					type="button"
					role="tab"
					aria-selected={selected}
					class="ng-btn"
					onclick={() => (filter = category.id)}
					style={selected
						? 'height:38px;padding:0 16px;border-radius:999px;background:#1E8B3C;color:#FFFFFF;font-weight:500;font-size:15px;line-height:normal;display:flex;align-items:center;white-space:nowrap;box-sizing:border-box;flex-shrink:0;'
						: 'height:38px;padding:0 16px;border-radius:999px;background:#FFFFFF;color:#10261A;border:1px solid #DCE6DF;font-size:15px;line-height:normal;display:flex;align-items:center;white-space:nowrap;box-sizing:border-box;flex-shrink:0;'}
				>
					{category.label}
				</button>
			{/each}
		</div>

		{#if loading}
			<p style="margin:12px 4px 0;font-size:14px;line-height:normal;font-weight:600;color:#5F6F66;">
				Lịch sử quét
			</p>
			<p style="margin:0;font-size:15px;line-height:1.45;color:#3F5560;">
				Đang tải lịch sử chẩn đoán…
			</p>
		{:else if error}
			<p style="margin:12px 4px 0;font-size:14px;line-height:normal;font-weight:600;color:#5F6F66;">
				Lịch sử quét
			</p>
			<p role="alert" style="margin:0;font-size:15px;line-height:1.45;color:#B42828;">
				Không tải được lịch sử chẩn đoán: {error}
			</p>
			<button
				type="button"
				class="ng-btn"
				onclick={() => void loadHistory()}
				style="height:38px;padding:0 16px;border-radius:999px;background:#1E8B3C;color:#FFFFFF;font-size:15px;font-weight:500;display:flex;align-items:center;align-self:flex-start;"
			>
				Thử lại
			</button>
		{:else if visibleGroups.length === 0}
			<p style="margin:12px 4px 0;font-size:14px;line-height:normal;font-weight:600;color:#5F6F66;">
				Chưa có lượt quét
			</p>
			<p style="margin:0;font-size:15px;line-height:1.45;color:#3F5560;">
				Ảnh bạn chụp và kết quả chẩn đoán sẽ được lưu tại đây.
			</p>
		{:else}
			{#each visibleGroups as group (group.label)}
				<p style="margin:12px 4px 0;font-size:14px;line-height:normal;font-weight:600;color:#5F6F66;">
					{group.label}
				</p>
				{#each group.items as item (item.id)}
					<button
						type="button"
						class="ng-btn"
						style="display:flex;align-items:center;gap:12px;padding:12px;background:#FFFFFF;border-radius:22px;box-shadow:0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07);color:#10261A;text-align:left;width:100%;box-sizing:border-box;"
						aria-label="{item.title} - {item.desc} - {item.status}"
						onclick={() => void goto(`/capture?case=${encodeURIComponent(item.id)}`)}
					>
						<span
							style="width:64px;height:64px;border-radius:14px;overflow:hidden;background:#EEF7E8;flex-shrink:0;"
						>
							{#if mediaUrls[item.id]}
								<img
									src={mediaUrls[item.id]}
									alt="Ảnh chẩn đoán đã tải lên"
									style="display:block;width:100%;height:100%;object-fit:cover;"
								/>
							{:else}
								<span
									role="img"
									aria-label="Chưa có ảnh chẩn đoán"
									style="display:flex;align-items:center;justify-content:center;width:100%;height:100%;"
								>
									<NgIcon name="camera" size={24} stroke="#3F7D3A" strokeWidth={1.8} />
								</span>
							{/if}
						</span>
						<span style="flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:4px;">
							<b style="font-size:16px;line-height:22px;font-weight:600;">{item.title}</b>
							<span style="font-size:13px;line-height:18px;color:#5F6F66;">{item.desc}</span>
							<span
								style="height:26px;padding:0 10px;border-radius:999px;background:{item.statusBg};color:{item.statusColor};font-size:12px;line-height:normal;font-weight:600;display:flex;align-items:center;white-space:nowrap;max-width:100%;"
							>
								{item.status}
							</span>
						</span>
					</button>
				{/each}
			{/each}
		{/if}
	</main>
</div>

<style>
	/* Long lists must scroll, not squeeze the filter tabs and cards. */
	main > * {
		flex-shrink: 0;
	}
</style>
