<script lang="ts">
	import { createQuery, useQueryClient } from '@tanstack/svelte-query';
	import { onDestroy, onMount } from 'svelte';
	import {
		Badge,
		Button,
		EmptyState,
		ErrorState,
		Icon,
		InlineBanner,
		PageHeader,
		SegmentedTabs,
		SelectCombobox,
		SkeletonRow,
	} from '#lib/components';
	import { authState } from '#lib/features/auth';
	import {
		CameraCaptureOverlay,
		type CameraPermission,
		DiagnosisResultCard,
		ImageQualityHint,
		PhotoAnalysisProgress,
	} from '#lib/features/camera';
	import {
		api,
		apiErrorMessage,
		type DiagnosisCaseResponse,
	} from '#lib/kernel/api';
	import type { DiagnosisPhotoPayload, OutboxItem, OutboxService } from '#lib/offline';
	import { replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import {
		type DiagnosisSubjectDomain,
		diagnosisCopy,
		diagnosisDomainCopy,
		diagnosisDomainOptions,
		diagnosisRoutes,
		diagnosisTabs,
	} from '../constants';
	import {
		captureFrameFromStream,
		pickImageFile,
		previewUrlForBlob,
		revokePreviewUrl,
	} from '../media';
	import {
		confidencePercent,
		diagnosisResultFromCase,
		failureMessageForCase,
		historyItemFromCase,
		isTerminalDiagnosisStatus,
		qualityFlagLabels,
		retakeGuidanceForCase,
		shouldPollDiagnosisCase,
		sortedCandidates,
	} from '../model';
	import {
		diagnosisCaseQueryOptions,
		diagnosisHistoryQueryOptions,
		diagnosisQueryKeys,
	} from '../queries';
	import DiagnosisFeedbackCard from './diagnosis-feedback-card.svelte';
	import DiagnosisSources from './diagnosis-sources.svelte';

	type DiagnosisTab = 'capture' | 'history';
	type CaptureStep = 'camera' | 'review' | 'submitting' | 'submit-error' | 'queued' | 'case';
	type SubmitStage = 'uploading' | 'creating';

	interface QueuedPhotoItem {
		id: string;
		detail?: string;
		failed: boolean;
		canRetry: boolean;
	}

	interface OfflineApi {
		appOutbox: OutboxService;
		isNavigatorOnline: () => boolean;
		isNetworkError: (error: unknown) => boolean;
	}

	function isDiagnosisPhotoPayload(
		payload: unknown,
	): payload is { kind: 'diagnosis_photo'; filename?: string } {
		return (
			payload !== null && typeof payload === 'object' && 'kind' in payload && payload.kind === 'diagnosis_photo'
		);
	}

	interface Props {
		pollIntervalMs?: number;
	}

	let { pollIntervalMs = 1000 }: Props = $props();

	const initialCaseId = page.url.searchParams.get('case')?.trim() ?? '';
	const isHistoryRoute = page.url.pathname.replace(/\/+$/, '').endsWith('/history');
	const initialTab: DiagnosisTab =
		(page.url.searchParams.get('view') === 'history' || isHistoryRoute) && !initialCaseId
			? 'history'
			: 'capture';
	const initialUnitId = page.url.searchParams.get('unitId')?.trim() ?? '';
	const initialField = page.url.searchParams.get('field')?.trim().toLowerCase() ?? '';
	const initialDomain: 'CROP' | 'LIVESTOCK' | 'AQUA' | undefined =
		initialField === 'crop'
			? 'CROP'
			: initialField === 'livestock'
				? 'LIVESTOCK'
				: initialField === 'aquaculture' || initialField === 'aqua'
					? 'AQUA'
					: undefined;
	let lastUrlHref = page.url.href;

	let activeTab = $state<DiagnosisTab>(initialTab);
	let captureStep = $state<CaptureStep>(initialCaseId ? 'case' : 'camera');
	let activeCaseId = $state(initialCaseId);
	let historyDomain = $state<'ALL' | DiagnosisSubjectDomain>('ALL');
	let createdCase = $state<DiagnosisCaseResponse | null>(null);
	let submitStage = $state<SubmitStage>('uploading');
	let uploadedMediaId = $state('');
	let uploadError = $state('');

	let permission = $state<CameraPermission>('idle');
	let stream = $state<MediaStream | null>(null);
	let cameraError = $state('');
	let captureBusy = $state(false);

	let selectedBlob = $state<Blob | null>(null);
	let selectedFilename = $state<string>(diagnosisCopy.camera.photoFilename);
	let selectedPhotoId = $state('');
	let previewUrl = $state('');
	let queueing = $state(false);
	let selectedUnitId = $state(initialUnitId);
	let unitChoices = $state<
		Array<{
			value: string;
			label: string;
			speciesId: string | null;
			domain: 'CROP' | 'LIVESTOCK' | 'AQUA' | null;
		}>
	>([]);
	let unitsLoading = $state(false);
	let unitsLoaded = $state(false);
	let selectingCandidate = $state(false);
	let candidateError = $state('');

	const queryClient = useQueryClient();
	const householdId = $derived(authState.session?.household.householdId ?? null);
	const tabs = diagnosisTabs.map((tab) => ({ value: tab.value, label: tab.label }));

	const caseQuery = createQuery(() =>
		diagnosisCaseQueryOptions(householdId, activeCaseId, pollIntervalMs),
	);
	const historyQuery = createQuery(() =>
		diagnosisHistoryQueryOptions(householdId, activeTab === 'history'),
	);

	const unitSelectOptions = $derived(
		unitChoices.map((unit) => ({ value: unit.value, label: unit.label })),
	);
	const selectedUnit = $derived(
		unitChoices.find((unit) => unit.value === selectedUnitId) ?? null,
	);
	const selectedSpeciesId = $derived(selectedUnit?.speciesId ?? null);
	const selectedDomain = $derived(selectedUnit?.domain ?? initialDomain);
	const activeDomain = $derived<DiagnosisSubjectDomain>(
		selectedDomain ?? initialDomain ?? 'CROP',
	);
	const domainCopy = $derived(
		diagnosisDomainCopy[activeDomain] ?? diagnosisDomainCopy.CROP,
	);

	const currentCase = $derived(
		caseQuery.data ??
			(createdCase && createdCase.caseId === activeCaseId ? createdCase : null),
	);
	const currentStatus = $derived((currentCase?.status ?? '').toUpperCase());
	const resultVm = $derived(currentCase ? diagnosisResultFromCase(currentCase) : null);
	const retakeGuidance = $derived(currentCase ? retakeGuidanceForCase(currentCase) : '');
	const retakeFlags = $derived(currentCase ? qualityFlagLabels(currentCase.quality) : []);
	const failedDetail = $derived(currentCase ? failureMessageForCase(currentCase) : '');
	const showCaseError = $derived(
		caseQuery.isError && (!currentCase || shouldPollDiagnosisCase(currentStatus)),
	);
	const historyItems = $derived(
		historyQuery.data
			? historyQuery.data
					.map((item) => historyItemFromCase(item))
					.filter((item) => historyDomain === 'ALL' || item.subjectDomain === historyDomain)
			: [],
	);
	let offlineItems = $state<OutboxItem[]>([]);
	let offlineApi: OfflineApi | null = null;
	let offlinePromise: Promise<OfflineApi> | null = null;
	let unsubscribeOutbox: (() => void) | null = null;
	let offlineDisposed = false;
	const queuedPhotos = $derived(
		offlineItems
			.filter((item) => isDiagnosisPhotoPayload(item.payload))
			.map(toQueuedPhoto),
	);

	async function ensureOffline(): Promise<OfflineApi> {
		if (offlineApi) return offlineApi;
		if (!offlinePromise) {
			// Keep the offline/Dexie chunk lazy so the diagnosis route stays within its JS budget.
			offlinePromise = (async () => {
				const mod = await import('#lib/offline');
				const loaded: OfflineApi = {
					appOutbox: mod.appOutbox,
					isNavigatorOnline: mod.isNavigatorOnline,
					isNetworkError: mod.isNetworkError,
				};
				const unsubscribe = mod.appOutbox.subscribe((event) => {
					offlineItems = mod.appOutbox.items;
					if (event.type !== 'processed') return;
					if (!isDiagnosisPhotoPayload(event.item.payload)) return;
					const result = event.result;
					if (
						!result ||
						typeof result !== 'object' ||
						!('caseId' in result) ||
						typeof result.caseId !== 'string'
					) {
						return;
					}
					const caseId = result.caseId;
					void queryClient.invalidateQueries({
						queryKey: diagnosisQueryKeys.history(householdId),
					});
					if (activeTab === 'capture' && captureStep === 'queued') {
						createdCase = null;
						activeCaseId = caseId;
						captureStep = 'case';
						void queryClient.invalidateQueries({
							queryKey: diagnosisQueryKeys.case(householdId, caseId),
						});
					}
				});
				if (offlineDisposed) {
					unsubscribe();
				} else {
					unsubscribeOutbox = unsubscribe;
				}
				await mod.appOutbox.ready();
				offlineItems = mod.appOutbox.items;
				if (
					activeTab === 'capture' &&
					captureStep === 'camera' &&
					!activeCaseId &&
					offlineItems.some((item) => isDiagnosisPhotoPayload(item.payload))
				) {
					stopStream();
					permission = 'idle';
					captureStep = 'queued';
				}
				offlineApi = loaded;
				return loaded;
			})();
		}
		return offlinePromise;
	}

	function toQueuedPhoto(item: OutboxItem): QueuedPhotoItem {
		const filename =
			item.payload &&
			typeof item.payload === 'object' &&
			'filename' in item.payload &&
			typeof item.payload.filename === 'string'
				? item.payload.filename
				: '';
		const detail = item.lastError || filename;
		return {
			id: String(item.id ?? item.idempotencyKey),
			failed: item.status === 'failed',
			canRetry: item.status === 'failed' || item.status === 'pending',
			...(detail ? { detail } : {}),
		};
	}

	function retryQueuedPhoto(id: string): void {
		const numeric = Number(id);
		if (!Number.isInteger(numeric)) return;
		void ensureOffline().then(({ appOutbox }) => appOutbox.retry(numeric));
	}

	function discardQueuedPhoto(id: string): void {
		const numeric = Number(id);
		if (!Number.isInteger(numeric)) return;
		void ensureOffline().then(({ appOutbox }) => appOutbox.discard(numeric));
	}

	$effect(() => {
		const href = page.url.href;
		if (href === lastUrlHref) return;
		lastUrlHref = href;
		syncFromUrl(page.url.searchParams);
	});

	$effect(() => {
		const data = caseQuery.data;
		if (
			data &&
			captureStep === 'case' &&
			data.caseId === activeCaseId &&
			isTerminalDiagnosisStatus(data.status)
		) {
			void queryClient.invalidateQueries({ queryKey: diagnosisQueryKeys.history(householdId) });
		}
	});

	async function loadUnits(): Promise<void> {
		if (unitsLoaded || unitsLoading) return;
		unitsLoading = true;
		try {
			const profile = await api.getFarmProfile();
			const choices: Array<{
				value: string;
				label: string;
				speciesId: string | null;
				domain: 'CROP' | 'LIVESTOCK' | 'AQUA' | null;
			}> = [];
			for (const site of profile.sites ?? []) {
				for (const unit of site.units ?? []) {
					const domain: 'CROP' | 'LIVESTOCK' | 'AQUA' | null =
						unit.domain === 'LIVESTOCK' || unit.domain === 'AQUA' || unit.domain === 'CROP'
							? unit.domain
							: null;
					if (initialDomain && domain && domain !== initialDomain) continue;
					choices.push({
						value: unit.id,
						label: `${unit.speciesLabel}${site.name ? ` · ${site.name}` : ''}`,
						speciesId: unit.speciesId ?? null,
						domain,
					});
				}
			}
			unitChoices = choices;
			if (selectedUnitId && !choices.some((unit) => unit.value === selectedUnitId)) {
				selectedUnitId = '';
			}
			if (!selectedUnitId && choices.length === 1) {
				selectedUnitId = choices[0]?.value ?? '';
			}
		} catch {
			// Unit context is optional; a failed profile read must not block diagnosis.
		} finally {
			unitsLoading = false;
			unitsLoaded = true;
		}
	}

	function photoIdempotencyKey(photoId: string): string {
		return `key-${photoId}`;
	}

	function syncCaseUrl(caseId: string): void {
		if (typeof window === 'undefined' || !caseId) return;
		const url = new URL(window.location.href);
		url.searchParams.set('case', caseId);
		url.searchParams.delete('view');
		lastUrlHref = `${url.pathname}${url.search}${url.hash}`;
		void replaceState(url, page.state ?? {});
	}

	function clearCaseUrl(): void {
		if (typeof window === 'undefined') return;
		const url = new URL(window.location.href);
		if (!url.searchParams.has('case') && !url.searchParams.has('view')) return;
		url.searchParams.delete('case');
		url.searchParams.delete('view');
		lastUrlHref = `${url.pathname}${url.search}${url.hash}`;
		void replaceState(url, page.state ?? {});
	}

	async function selectCandidate(candidateId: string): Promise<void> {
		const caseId = activeCaseId;
		if (!caseId || selectingCandidate) return;
		selectingCandidate = true;
		candidateError = '';
		try {
			const updated = await api.selectDiagnosisCandidate(caseId, candidateId);
			queryClient.setQueryData(diagnosisQueryKeys.case(householdId, caseId), updated);
			if (createdCase?.caseId === caseId) createdCase = updated;
			void queryClient.invalidateQueries({
				queryKey: diagnosisQueryKeys.history(householdId),
			});
		} catch (error) {
			candidateError = apiErrorMessage(error);
		} finally {
			selectingCandidate = false;
		}
	}

	onMount(() => {
		if (captureStep === 'camera' && activeTab === 'capture') {
			void requestCamera();
		}
		void ensureOffline();
		void loadUnits();
	});

	onDestroy(() => {
		offlineDisposed = true;
		unsubscribeOutbox?.();
		stopStream();
		revokePreviewUrl(previewUrl);
	});

	function stopStream(): void {
		if (stream) {
			for (const track of stream.getTracks()) track.stop();
		}
		stream = null;
	}

	function clearSelectedImage(): void {
		revokePreviewUrl(previewUrl);
		previewUrl = '';
		selectedBlob = null;
		selectedFilename = diagnosisCopy.camera.photoFilename;
		selectedPhotoId = '';
	}

	function createPhotoId(): string {
		const random =
			typeof globalThis.crypto?.randomUUID === 'function'
				? globalThis.crypto.randomUUID()
				: `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
		return `photo-${random}`;
	}

	async function requestCamera(): Promise<void> {
		if (captureStep !== 'camera' || activeTab !== 'capture') return;
		if (
			typeof navigator === 'undefined' ||
			!navigator.mediaDevices?.getUserMedia
		) {
			permission = 'error';
			cameraError = diagnosisCopy.camera.unavailable;
			return;
		}
		permission = 'requesting';
		cameraError = '';
		try {
			stopStream();
			const media = await navigator.mediaDevices.getUserMedia({
				video: { facingMode: 'environment' },
				audio: false,
			});
			if (captureStep !== 'camera' || activeTab !== 'capture') {
				for (const track of media.getTracks()) track.stop();
				return;
			}
			stream = media;
			permission = 'ready';
		} catch (error) {
			const denied =
				error instanceof Error &&
				(error.name === 'NotAllowedError' || error.name === 'SecurityError');
			permission = denied ? 'denied' : 'error';
			cameraError = denied ? diagnosisCopy.camera.denied : diagnosisCopy.camera.unavailable;
		}
	}

	function chooseImage(blob: Blob, filename: string): void {
		revokePreviewUrl(previewUrl);
		selectedBlob = blob;
		selectedFilename = filename || diagnosisCopy.camera.photoFilename;
		selectedPhotoId = createPhotoId();
		previewUrl = previewUrlForBlob(blob);
		uploadedMediaId = '';
		uploadError = '';
		captureStep = 'review';
	}

	async function capturePhoto(): Promise<void> {
		if (captureBusy || !stream) return;
		captureBusy = true;
		cameraError = '';
		try {
			const blob = await captureFrameFromStream(stream);
			if (!blob || blob.size === 0) {
				cameraError = diagnosisCopy.camera.captureFailed;
				return;
			}
			stopStream();
			permission = 'idle';
			chooseImage(blob, diagnosisCopy.camera.photoFilename);
		} finally {
			captureBusy = false;
		}
	}

	async function chooseFromGallery(): Promise<void> {
		if (captureBusy) return;
		try {
			const file = await pickImageFile();
			if (!file) return;
			stopStream();
			permission = 'idle';
			chooseImage(file, file.name);
		} catch {
			cameraError = diagnosisCopy.camera.unavailable;
			permission = 'error';
		}
	}

	function startNewPhoto(): void {
		stopStream();
		clearSelectedImage();
		uploadedMediaId = '';
		uploadError = '';
		createdCase = null;
		activeCaseId = '';
		captureStep = 'camera';
		activeTab = 'capture';
		permission = 'idle';
		cameraError = '';
		clearCaseUrl();
		void requestCamera();
	}

	async function queueSelectedPhoto(): Promise<void> {
		if (!selectedBlob) return;
		if (!selectedPhotoId) selectedPhotoId = createPhotoId();
		const photoId = selectedPhotoId;
		const payload: DiagnosisPhotoPayload = {
			kind: 'diagnosis_photo',
			file: selectedBlob,
			filename: selectedFilename,
			purpose: 'DIAGNOSIS_PHOTO',
			...(uploadedMediaId ? { mediaId: uploadedMediaId } : {}),
			...(selectedUnitId ? { unitId: selectedUnitId } : {}),
			...(selectedSpeciesId ? { speciesId: selectedSpeciesId } : {}),
			...(selectedDomain ? { domain: selectedDomain } : {}),
		};
		try {
			const { appOutbox } = await ensureOffline();
			// Stable key per selected image so repeated taps/reloads cannot enqueue duplicates.
			await appOutbox.enqueue({
				clientTurnId: photoId,
				idempotencyKey: photoIdempotencyKey(photoId),
				modality: 'image',
				payload,
			});
			uploadError = '';
			captureStep = 'queued';
		} catch (error) {
			uploadError = apiErrorMessage(error);
			captureStep = 'submit-error';
		}
	}

	async function submitSelectedImage(): Promise<void> {
		if (
			!selectedBlob ||
			captureStep === 'submitting' ||
			captureStep === 'queued' ||
			queueing
		) {
			return;
		}
		uploadError = '';
		queueing = true;
		try {
			let offline: OfflineApi;
			try {
				offline = await ensureOffline();
			} catch (error) {
				uploadError = apiErrorMessage(error);
				captureStep = 'submit-error';
				return;
			}
			if (!offline.isNavigatorOnline()) {
				await queueSelectedPhoto();
				return;
			}
			captureStep = 'submitting';
			submitStage = 'uploading';
			try {
				let mediaId = uploadedMediaId;
				if (!mediaId) {
					const uploaded = await api.uploadMediaAsset(
						selectedBlob,
						selectedFilename,
						'DIAGNOSIS_PHOTO',
					);
					mediaId = uploaded.mediaId;
					uploadedMediaId = mediaId;
				}
				submitStage = 'creating';
				if (!selectedPhotoId) selectedPhotoId = createPhotoId();
				const created = await api.createDiagnosisCase({
					mediaIds: [mediaId],
					idempotencyKey: photoIdempotencyKey(selectedPhotoId),
					...(selectedUnitId ? { unitId: selectedUnitId } : {}),
					...(selectedSpeciesId ? { speciesId: selectedSpeciesId } : {}),
					...(selectedDomain ? { domain: selectedDomain } : {}),
				});
				createdCase = created;
				activeCaseId = created.caseId;
				captureStep = 'case';
				queryClient.setQueryData(
					diagnosisQueryKeys.case(householdId, created.caseId),
					created,
				);
				syncCaseUrl(created.caseId);
				void queryClient.invalidateQueries({
					queryKey: diagnosisQueryKeys.history(householdId),
				});
			} catch (error) {
				if (offline.isNetworkError(error)) {
					await queueSelectedPhoto();
					return;
				}
				uploadError = apiErrorMessage(error);
				captureStep = 'submit-error';
			}
		} finally {
			queueing = false;
		}
	}

	function selectTab(next: string): void {
		const tab: DiagnosisTab = next === 'history' ? 'history' : 'capture';
		if (tab === activeTab) return;
		if (tab === 'history') {
			stopStream();
			permission = 'idle';
			activeTab = 'history';
			return;
		}
		activeTab = 'capture';
		if (captureStep === 'camera') {
			permission = 'idle';
			void requestCamera();
		}
	}

	function openHistoryCase(caseId: string): void {
		stopStream();
		clearSelectedImage();
		uploadedMediaId = '';
		uploadError = '';
		candidateError = '';
		createdCase = null;
		activeCaseId = caseId;
		captureStep = 'case';
		activeTab = 'capture';
		permission = 'idle';
		cameraError = '';
		syncCaseUrl(caseId);
		void queryClient.invalidateQueries({
			queryKey: diagnosisQueryKeys.case(householdId, caseId),
		});
	}

	function resetCaptureState(): void {
		createdCase = null;
		activeCaseId = '';
		activeTab = 'capture';
		captureStep = 'camera';
		uploadedMediaId = '';
		uploadError = '';
		permission = 'idle';
		cameraError = '';
	}

	function syncFromUrl(params: Pick<URLSearchParams, 'get'>): void {
		const caseParam = params.get('case')?.trim() ?? '';
		const unitParam = params.get('unitId')?.trim() ?? '';
		if (unitParam && unitChoices.some((unit) => unit.value === unitParam)) {
			selectedUnitId = unitParam;
		}
		if (caseParam) {
			if (
				caseParam !== activeCaseId ||
				captureStep !== 'case' ||
				activeTab !== 'capture'
			) {
				stopStream();
				clearSelectedImage();
				resetCaptureState();
				activeCaseId = caseParam;
				captureStep = 'case';
				void queryClient.invalidateQueries({
					queryKey: diagnosisQueryKeys.case(householdId, caseParam),
				});
			}
			return;
		}
		if (params.get('view') === 'history') {
			if (activeTab !== 'history' || activeCaseId || captureStep !== 'camera') {
				stopStream();
				clearSelectedImage();
				resetCaptureState();
				activeTab = 'history';
			}
			return;
		}
		if (activeTab !== 'capture' || activeCaseId || captureStep !== 'camera' || selectedBlob) {
			startNewPhoto();
		}
	}

	const analyzingCopy = $derived(
		captureStep === 'submitting'
			? submitStage === 'uploading'
				? diagnosisCopy.processing.uploading
				: diagnosisCopy.processing.creating
			: diagnosisCopy.processing.analyzing,
	);
</script>

<svelte:head>
	<title>{diagnosisCopy.metaTitle}</title>
	<meta name="description" content={diagnosisCopy.metaDescription} />
</svelte:head>

<div class="app-frame flex min-h-dvh flex-col bg-surface-board">
	<PageHeader
		title={diagnosisCopy.headerTitle}
		backHref={resolve(diagnosisRoutes.home)}
		backLabel={diagnosisCopy.backLabel}
	>
		<SegmentedTabs
			value={activeTab}
			items={tabs}
			ariaLabel={diagnosisCopy.tabsLabel}
			onchange={selectTab}
		/>
	</PageHeader>

	<main class="flex-1 px-4 pt-4 pb-[calc(32px+env(safe-area-inset-bottom,0px))]">
		<div class="mx-auto flex w-full max-w-[430px] flex-col gap-3.5">
			{#if activeTab === 'history'}
				{#if historyQuery.isPending}
					<div
						role="status"
						aria-label={diagnosisCopy.history.loading}
						class="flex flex-col gap-3"
					>
						<p class="m-0 text-14 text-ink-2">{diagnosisCopy.history.loading}</p>
						<SkeletonRow />
						<SkeletonRow />
					</div>
				{:else if historyQuery.isError}
					<ErrorState
						title={diagnosisCopy.history.errorTitle}
						description={apiErrorMessage(historyQuery.error)}
						actionLabel={diagnosisCopy.history.retry}
						onAction={() => void historyQuery.refetch()}
					/>
				{:else}
					<div class="flex flex-col gap-3">
						<fieldset
							class="m-0 flex flex-wrap gap-2 border-0 p-0"
							aria-label="Lọc lĩnh vực lịch sử chẩn đoán"
						>
							<button
								type="button"
								class="min-h-11 rounded-pill border px-3.5 text-14 font-medium {historyDomain === 'ALL'
									? 'border-green-600 bg-mint-100 text-green-700'
									: 'border-card-border bg-white text-ink-2'}"
								aria-pressed={historyDomain === 'ALL'}
								onclick={() => (historyDomain = 'ALL')}
							>
								Tất cả
							</button>
							{#each diagnosisDomainOptions as option (option.value)}
								<button
									type="button"
									class="min-h-11 rounded-pill border px-3.5 text-14 font-medium {historyDomain === option.value
										? 'border-green-600 bg-mint-100 text-green-700'
										: 'border-card-border bg-white text-ink-2'}"
									aria-pressed={historyDomain === option.value}
									onclick={() => (historyDomain = option.value)}
								>
									{option.label}
								</button>
							{/each}
						</fieldset>
						{#if historyItems.length === 0}
							<EmptyState
								title={diagnosisCopy.history.emptyTitle}
								description={diagnosisCopy.history.emptyDescription}
							/>
						{/if}
						<div class="flex flex-col gap-2.5">
						{#each historyItems as item (item.caseId)}
							<button
								type="button"
								class="flex w-full items-start gap-3 rounded-[20px] border-[1.5px] border-card-border bg-white p-3.5 text-left transition-transform active:scale-[0.995]"
								onclick={() => openHistoryCase(item.caseId)}
							>
								<span
									class="flex size-11 shrink-0 items-center justify-center rounded-pill bg-mint-100 text-green-700"
									aria-hidden="true"
								>
									<Icon name="sau-benh" size={22} strokeWidth={1.75} />
								</span>
								<span class="flex min-w-0 flex-1 flex-col gap-1">
									<span class="flex items-center justify-between gap-2">
										<span class="min-w-0 truncate text-16 font-semibold text-ink">
											{item.title}
										</span>
										<Badge tone={item.tone} compact>{item.statusLabel}</Badge>
									</span>
									<span class="type-caption text-ink-2">{item.subtitle}</span>
									<span class="text-13 text-ink-2">{item.timeLabel}</span>
								</span>
								<Icon
									name="chevron-right"
									size={18}
									strokeWidth={1.75}
									class="mt-2 shrink-0 text-ink-2"
								/>
							</button>
						{/each}
						</div>
					</div>
				{/if}
			{:else if captureStep === 'case' && activeCaseId}
				{#if showCaseError}
					<div class="flex flex-col gap-2">
						<ErrorState
							title={diagnosisCopy.caseError.title}
							description={apiErrorMessage(caseQuery.error)}
							actionLabel={diagnosisCopy.caseError.retry}
							onAction={() => void caseQuery.refetch()}
						/>
						<Button variant="tonal-green" size="m" full onclick={startNewPhoto}>
							{diagnosisCopy.failed.newPhoto}
						</Button>
					</div>
				{:else if caseQuery.isPending && !currentCase}
					<DiagnosisResultCard loading />
				{:else if currentCase}
					{#if currentStatus === 'COMPLETED'}
						{#if resultVm}
							<DiagnosisResultCard result={resultVm} onRetake={startNewPhoto} />
							{#if currentCase.candidates.length > 1}
								<section
									class="flex flex-col gap-2 rounded-card border-[1.5px] border-card-border bg-white p-4"
									aria-labelledby="diagnosis-candidate-heading"
								>
									<header class="flex flex-col gap-1">
										<h2 id="diagnosis-candidate-heading" class="type-card-title m-0 text-ink">
											{diagnosisCopy.result.chooseCandidateTitle}
										</h2>
										<p class="m-0 type-caption text-ink-2">
											{diagnosisCopy.result.chooseCandidateHint}
										</p>
									</header>
									{#if candidateError}
										<InlineBanner tone="danger" description={candidateError} />
									{/if}
									<div class="flex flex-col gap-2">
										{#each sortedCandidates(currentCase) as candidate (candidate.candidateId)}
											{@const selected =
												currentCase.selectedCandidateId === candidate.candidateId}
											<button
												type="button"
												class="flex w-full items-center justify-between gap-2 rounded-block border-[1.5px] px-3 py-2.5 text-left text-15 font-medium {selected
													? 'border-green-600 bg-mint-50 text-green-700'
													: 'border-line-soft bg-white text-ink'}"
												aria-pressed={selected}
												disabled={selectingCandidate}
												onclick={() => void selectCandidate(candidate.candidateId)}
											>
												<span>{candidate.label}</span>
												<span class="type-caption text-ink-2">
													{confidencePercent(candidate.confidence)}%
													{selected ? ` · ${diagnosisCopy.result.selectedCandidate}` : ''}
												</span>
											</button>
										{/each}
									</div>
								</section>
							{/if}
							<DiagnosisSources diagnosisCase={currentCase} />
							<a
								href="/farm"
								class="inline-flex min-h-11 items-center justify-center rounded-pill border border-green-600 px-4 text-15 font-semibold text-green-700"
							>
								{diagnosisCopy.result.viewInFarm}
							</a>
							{#key currentCase.caseId}
								<DiagnosisFeedbackCard caseId={currentCase.caseId} />
							{/key}
						{:else}
							<ErrorState
								title={diagnosisCopy.failed.title}
								description={diagnosisCopy.failed.defaultDetail}
								actionLabel={diagnosisCopy.failed.newPhoto}
								onAction={startNewPhoto}
							/>
						{/if}
					{:else if currentStatus === 'NEEDS_RETAKE'}
						<article
							class="flex flex-col gap-3 rounded-card border-[1.5px] border-orange-border bg-orange-50 p-4 text-ink"
						>
							<header class="flex items-start gap-3">
								<span
									class="flex size-11 shrink-0 items-center justify-center rounded-pill bg-white text-orange-ink shadow-lift-sm"
									aria-hidden="true"
								>
									<Icon name="alert-dot" size={22} strokeWidth={2} />
								</span>
								<div class="flex min-w-0 flex-1 flex-col items-start gap-1">
									<h2 class="type-card-title m-0 text-ink">{diagnosisCopy.retake.title}</h2>
									<Badge tone="warn" compact>{diagnosisCopy.retake.qualityLabel}</Badge>
								</div>
							</header>
							<InlineBanner tone="warn" description={retakeGuidance} />
							{#if retakeFlags.length > 0}
								<ul class="m-0 flex list-none flex-wrap gap-2 p-0">
									{#each retakeFlags as flag (flag)}
										<li
											class="inline-flex items-center gap-1.5 rounded-pill bg-yellow-50 px-3 py-1.5 text-13 font-medium text-yellow-ink"
										>
											<Icon name="alert-dot" size={15} strokeWidth={2.25} class="shrink-0" />
											{flag}
										</li>
									{/each}
								</ul>
							{/if}
							<Button variant="primary" size="l" full onclick={startNewPhoto}>
								{diagnosisCopy.retake.retakeButton}
							</Button>
						</article>
					{:else if currentStatus === 'FAILED'}
						<ErrorState
							title={diagnosisCopy.failed.title}
							description={failedDetail}
							actionLabel={diagnosisCopy.failed.newPhoto}
							onAction={startNewPhoto}
						/>
					{:else}
						<div class="flex flex-col gap-3">
							<PhotoAnalysisProgress
								activeStep={1}
								previewUrl={previewUrl || undefined}
								previewAlt={domainCopy.previewAlt}
							/>
							<p role="status" class="m-0 text-center text-15 text-ink-2">
								{diagnosisCopy.processing.analyzing}
							</p>
						</div>
					{/if}
				{:else}
					<DiagnosisResultCard loading />
				{/if}
		{:else if captureStep === 'queued'}
			<div class="flex flex-col gap-3">
				<InlineBanner
					tone="warn"
					title={diagnosisCopy.offline.waiting}
					description={diagnosisCopy.offline.detail}
				/>
				<div class="flex flex-col gap-2">
					<div class="flex items-center justify-between gap-2 px-1">
						<h2 class="type-card-title m-0 text-ink">{diagnosisCopy.offline.queueTitle}</h2>
						{#if queuedPhotos.length}
							<span class="type-caption text-ink-2">{queuedPhotos.length} mục</span>
						{/if}
					</div>
					{#if queuedPhotos.length}
						<ul class="m-0 flex list-none flex-col gap-2 p-0">
							{#each queuedPhotos as item (item.id)}
								<li
									class="flex flex-col gap-2 rounded-block border border-line-soft bg-surface-tint p-3"
								>
									<div class="flex items-start justify-between gap-2">
										<div class="flex min-w-0 flex-1 flex-col gap-0.5">
											<span class="text-15 font-medium text-ink">
												{diagnosisCopy.offline.photoLabel}
											</span>
											{#if item.detail}
												<span class="type-caption text-ink-2">{item.detail}</span>
											{/if}
										</div>
										<Badge compact tone={item.failed ? 'danger' : 'warn'}>
											{item.failed ? diagnosisCopy.offline.failed : diagnosisCopy.offline.pending}
										</Badge>
									</div>
									<div class="flex flex-wrap gap-2">
										{#if item.canRetry}
											<Button
												variant="tonal-blue"
												size="m"
												onclick={() => retryQueuedPhoto(item.id)}
											>
												{diagnosisCopy.uploadError.retry}
											</Button>
										{/if}
										<Button
											variant="tonal-green"
											size="m"
											onclick={() => discardQueuedPhoto(item.id)}
										>
											{diagnosisCopy.offline.discard}
										</Button>
									</div>
								</li>
							{/each}
						</ul>
					{:else}
						<p class="m-0 type-body text-ink-2">{diagnosisCopy.offline.empty}</p>
					{/if}
				</div>
				<Button variant="tonal-green" size="m" full onclick={startNewPhoto}>
					{diagnosisCopy.offline.otherPhoto}
				</Button>
			</div>
		{:else if captureStep === 'submitting'}
			<div class="flex flex-col gap-3">
					<PhotoAnalysisProgress
						activeStep={submitStage === 'creating' ? 1 : 0}
						previewUrl={previewUrl || undefined}
						previewAlt={domainCopy.previewAlt}
					/>
					<p role="status" class="m-0 text-center text-15 text-ink-2">{analyzingCopy}</p>
				</div>
			{:else if captureStep === 'submit-error'}
				<div class="flex flex-col gap-2">
					<ErrorState
						title={diagnosisCopy.uploadError.title}
						description={uploadError}
						actionLabel={diagnosisCopy.uploadError.retry}
						onAction={() => void submitSelectedImage()}
					/>
					<Button variant="tonal-green" size="m" full onclick={startNewPhoto}>
						{diagnosisCopy.uploadError.otherPhoto}
					</Button>
				</div>
			{:else if captureStep === 'review' && selectedBlob}
				<div class="flex flex-col gap-3">
					{#if unitsLoading || unitChoices.length > 0}
						<SelectCombobox
							label={diagnosisCopy.result.unitLabel}
							options={unitSelectOptions}
							bind:value={selectedUnitId}
							placeholder={diagnosisCopy.result.unitPlaceholder}
							loading={unitsLoading}
						/>
					{/if}
					<ImageQualityHint
						previewUrl={previewUrl}
						previewAlt={domainCopy.previewAlt}
						issues={[]}
						disabled={captureBusy || queueing}
						onRetake={startNewPhoto}
						onConfirm={() => void submitSelectedImage()}
						onGallery={() => void chooseFromGallery()}
					/>
				</div>
			{:else}
				<section class="flex flex-col gap-3">
					<header class="flex flex-col gap-1 px-1">
						<h2 class="type-section m-0 text-ink">{domainCopy.cameraTitle}</h2>
						<p class="m-0 type-caption text-ink-2">{domainCopy.cameraHint}</p>
					</header>
					<CameraCaptureOverlay
						mode="diagnosis"
						permission={permission}
						errorMessage={cameraError || undefined}
						stream={stream}
						busy={captureBusy}
						onCapture={() => void capturePhoto()}
						onGallery={() => void chooseFromGallery()}
						onRequestPermission={() => void requestCamera()}
						onRetry={() => void requestCamera()}
					/>
				</section>
			{/if}
		</div>
	</main>
</div>
