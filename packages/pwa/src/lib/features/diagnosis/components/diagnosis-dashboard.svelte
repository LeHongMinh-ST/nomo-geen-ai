<script lang="ts">
	import { createQuery, useQueryClient } from '@tanstack/svelte-query';
	import { onDestroy, onMount } from 'svelte';
	import {
		Badge,
		Button,
		ButtonLink,
		EmptyState,
		ErrorState,
		Icon,
		InlineBanner,
		PageHeader,
		SegmentedTabs,
		SelectCombobox,
		SkeletonRow,
	} from '#lib/components';
	import type { SelectOption } from '#lib/components/types';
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
		type FarmProfileUnit,
		uploadAndCreateDiagnosisCase,
	} from '#lib/kernel/api';
	import type { DiagnosisPhotoPayload, OutboxItem, OutboxService } from '#lib/offline';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import {
		type DiagnosisField,
		type DiagnosisSubjectDomain,
		diagnosisCopy,
		diagnosisDomainForField,
		diagnosisDomainOptions,
		diagnosisFieldCopy,
		diagnosisRoutes,
		diagnosisTabs,
	} from '../constants';
	import {
		captureFrameFromStream,
		type DiagnosisImageValidationError,
		pickImageFile,
		previewUrlForBlob,
		revokePreviewUrl,
		validateDiagnosisImage,
	} from '../media';
	import {
		diagnosisCaseStatusLabel,
		diagnosisFieldForDomain,
		diagnosisProcessingMessage,
		diagnosisResultFromCase,
		failureMessageForCase,
		historyItemFromCase,
		isTerminalDiagnosisStatus,
		normalizeDiagnosisField,
		qualityFlagLabels,
		retakeGuidanceForCase,
		shouldPollDiagnosisCase,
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

	interface SubmissionContext {
		unitId?: string;
		speciesId?: string;
		domain?: DiagnosisSubjectDomain;
		originConversationId?: string;
	}

	interface LoadedUnit extends FarmProfileUnit {
		siteName: string;
	}

	function isDiagnosisPhotoPayload(
		payload: unknown,
	): payload is { kind: 'diagnosis_photo'; filename?: string } {
		return (
			payload !== null &&
			typeof payload === 'object' &&
			'kind' in payload &&
			payload.kind === 'diagnosis_photo'
		);
	}

	interface Props {
		pollIntervalMs?: number;
	}

	let { pollIntervalMs = 1000 }: Props = $props();

	const searchParams = page.url.searchParams;
	const initialCaseId = searchParams.get('case')?.trim() ?? '';
	const initialFieldParam = searchParams.get('field')?.trim() ?? '';
	const initialDomainParam = searchParams.get('domain')?.trim() ?? '';
	const initialUnitParam = searchParams.get('unitId')?.trim() ?? '';
	const initialSpeciesParam = searchParams.get('speciesId')?.trim() ?? '';
	const initialOriginConversationId = searchParams.get('originConversationId')?.trim() ?? '';
	const initialTab: DiagnosisTab =
		searchParams.get('view') === 'history' && !initialCaseId ? 'history' : 'capture';
	let lastUrlHref = page.url.href;

	let activeTab = $state<DiagnosisTab>(initialTab);
	let captureStep = $state<CaptureStep>(initialCaseId ? 'case' : 'camera');
	let activeCaseId = $state(initialCaseId);
	let createdCase = $state<DiagnosisCaseResponse | null>(null);
	let submitStage = $state<SubmitStage>('uploading');
	let uploadedMediaId = $state('');
	let uploadError = $state('');
	let submissionContext = $state<SubmissionContext | null>(null);

	let permission = $state<CameraPermission>('idle');
	let stream = $state<MediaStream | null>(null);
	let cameraError = $state('');
	let captureBusy = $state(false);

	let selectedBlob = $state<Blob | null>(null);
	let selectedFilename = $state<string>(diagnosisCopy.camera.photoFilename);
	let selectedPhotoId = $state('');
	let previewUrl = $state('');
	let queueing = $state(false);
	let qualityError = $state('');

	let historyDomain = $state<'ALL' | DiagnosisSubjectDomain>('ALL');
	let contextField = $state<DiagnosisField | null>(
		normalizeDiagnosisField(initialFieldParam) ?? diagnosisFieldForDomain(initialDomainParam),
	);
	let units = $state<LoadedUnit[]>([]);
	let unitsLoading = $state(true);
	let unitsLoadError = $state('');
	let selectedUnitId = $state(initialUnitParam);
	let selectedSpeciesId = $state(initialSpeciesParam);

	let selectingCandidateId = $state('');
	let selectCandidateError = $state('');
	let lastSelectedCandidateId = '';
	let terminalInvalidatedCaseId = '';

	const queryClient = useQueryClient();
	const householdId = $derived(authState.session?.household.householdId ?? null);
	const tabs = diagnosisTabs.map((tab) => ({ value: tab.value, label: tab.label }));

	const caseQuery = createQuery(() =>
		diagnosisCaseQueryOptions(householdId, activeCaseId, pollIntervalMs),
	);
	const historyQuery = createQuery(() =>
		diagnosisHistoryQueryOptions(householdId, activeTab === 'history'),
	);

	const currentCase = $derived(
		caseQuery.data ??
			(createdCase && createdCase.caseId === activeCaseId ? createdCase : null),
	);
	const currentStatus = $derived((currentCase?.status ?? '').toUpperCase());
	const resultVm = $derived(currentCase ? diagnosisResultFromCase(currentCase) : null);
	const statusLabel = $derived(diagnosisCaseStatusLabel(currentStatus));
	const retakeGuidance = $derived(currentCase ? retakeGuidanceForCase(currentCase) : '');
	const retakeFlags = $derived(currentCase ? qualityFlagLabels(currentCase.quality) : []);
	const failedDetail = $derived(currentCase ? failureMessageForCase(currentCase) : '');
	const showCaseError = $derived(
		caseQuery.isError && (!currentCase || shouldPollDiagnosisCase(currentStatus)),
	);
	const historyItems = $derived(
		historyQuery.data ? historyQuery.data.map((item) => historyItemFromCase(item)) : [],
	);
	const visibleHistoryItems = $derived(
		historyDomain === 'ALL'
			? historyItems
			: historyItems.filter((item) => item.subjectDomain === historyDomain),
	);
	const selectedUnit = $derived(units.find((unit) => unit.id === selectedUnitId));
	const effectiveField = $derived<DiagnosisField>(
		contextField ?? diagnosisFieldForDomain(selectedUnit?.domain) ?? 'crop',
	);
	const fieldCopy = $derived(diagnosisFieldCopy[effectiveField]);
	const farmHref = $derived(
		(() => {
			const unitId = currentCase?.unitId ?? selectedUnitId;
			const base = resolve(diagnosisRoutes.farm);
			const query = unitId ? `?unitId=${encodeURIComponent(unitId)}` : '';
			return `${base}${query}#farm-health-heading`;
		})(),
	);

	const unitOptions = $derived<SelectOption[]>([
		{ value: '', label: diagnosisCopy.context.unitNone },
		...units.map((unit) => ({
			value: unit.id,
			label: unit.speciesLabel || unit.id,
			...(unit.siteName ? { description: unit.siteName } : {}),
		})),
	]);

	const speciesOptions = $derived.by<SelectOption[]>(() => {
		const options: SelectOption[] = [
			{ value: '', label: diagnosisCopy.context.speciesNone },
		];
		const seen = new Set<string>();
		for (const unit of units) {
			if (!unit.speciesId || seen.has(unit.speciesId)) continue;
			seen.add(unit.speciesId);
			options.push({
				value: unit.speciesId,
				label: unit.speciesLabel || unit.speciesId,
			});
		}
		if (selectedSpeciesId && !seen.has(selectedSpeciesId)) {
			options.push({ value: selectedSpeciesId, label: selectedSpeciesId });
		}
		return options;
	});

	let offlineItems = $state<OutboxItem[]>([]);
	let offlineApi: OfflineApi | null = null;
	let offlinePromise: Promise<OfflineApi> | null = null;
	let unsubscribeOutbox: (() => void) | null = null;
	let offlineDisposed = false;
	const queuedPhotos = $derived(
		offlineItems.filter((item) => isDiagnosisPhotoPayload(item.payload)).map(toQueuedPhoto),
	);

	const analyzingCopy = $derived(
		captureStep === 'submitting'
			? submitStage === 'uploading'
				? diagnosisCopy.processing.uploading
				: diagnosisCopy.processing.creating
			: diagnosisProcessingMessage(currentStatus),
	);
	const analysisStep = $derived.by(() => {
		switch (currentStatus) {
			case 'QUEUED':
			case 'DRAFT':
				return 0;
			case 'QUALITY_CHECK':
				return 1;
			default:
				return 2;
		}
	});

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
					invalidateDependentQueries();
					if (activeTab === 'capture' && captureStep === 'queued') {
						createdCase = null;
						activeCaseId = caseId;
						captureStep = 'case';
						terminalInvalidatedCaseId = '';
						navigateDiagnosis('capture', caseId, { replaceState: true });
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
		if (!data || captureStep !== 'case' || data.caseId !== activeCaseId) return;
		if (
			isTerminalDiagnosisStatus(data.status) &&
			terminalInvalidatedCaseId !== data.caseId
		) {
			terminalInvalidatedCaseId = data.caseId;
			invalidateDependentQueries();
		}
	});

	onMount(() => {
		if (captureStep === 'camera' && activeTab === 'capture') {
			void requestCamera();
		}
		void loadFarmUnits();
		void ensureOffline();
	});

	onDestroy(() => {
		offlineDisposed = true;
		unsubscribeOutbox?.();
		stopStream();
		revokePreviewUrl(previewUrl);
		if (activeCaseId) {
			void queryClient.cancelQueries({
				queryKey: diagnosisQueryKeys.case(householdId, activeCaseId),
			});
		}
	});

	function invalidateDependentQueries(): void {
		void queryClient.invalidateQueries({ queryKey: diagnosisQueryKeys.history(householdId) });
		const scope = householdId ?? 'anonymous';
		void queryClient.invalidateQueries({ queryKey: ['farmProfile', scope] });
		void queryClient.invalidateQueries({ queryKey: ['farm-records', scope, 'profile'] });
	}

	async function loadFarmUnits(): Promise<void> {
		unitsLoading = true;
		unitsLoadError = '';
		try {
			const profile = await api.getFarmProfile();
			const loaded: LoadedUnit[] = profile.sites.flatMap((site) =>
				(site.units ?? []).map((unit) => ({ ...unit, siteName: site.name })),
			);
			units = loaded;
			if (loaded.length > 0) {
				const requestedUnit = selectedUnitId.trim();
				const matched = requestedUnit
					? loaded.find((unit) => unit.id === requestedUnit)
					: undefined;
				if (matched) {
					selectedUnitId = matched.id;
					if (!selectedSpeciesId && matched.speciesId) {
						selectedSpeciesId = matched.speciesId;
					}
				} else if (requestedUnit) {
					selectedUnitId = '';
				} else if (loaded.length === 1) {
					const only = loaded[0];
					if (only) {
						selectedUnitId = only.id;
						if (!selectedSpeciesId && only.speciesId) {
							selectedSpeciesId = only.speciesId;
						}
					}
				}
			}
			const current = loaded.find((unit) => unit.id === selectedUnitId);
			if (!selectedSpeciesId && current?.speciesId) {
				selectedSpeciesId = current.speciesId;
			}
		} catch (error) {
			if (units.length === 0) unitsLoadError = apiErrorMessage(error);
		} finally {
			unitsLoading = false;
		}
	}

	function handleUnitChange(value: string): void {
		selectedUnitId = value;
		const unit = units.find((item) => item.id === value);
		if (unit?.speciesId) {
			selectedSpeciesId = unit.speciesId;
		} else if (!value) {
			selectedSpeciesId = '';
		}
	}

	function handleSpeciesChange(value: string): void {
		selectedSpeciesId = value;
	}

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

	function imageValidationMessage(error: DiagnosisImageValidationError): string {
		const copy = diagnosisCopy.uploadError;
		if (error === 'too-large') return copy.tooLarge;
		if (error === 'empty') return copy.empty;
		if (error === 'mime-mismatch') return copy.mimeMismatch;
		if (error === 'unreadable') return copy.unreadable;
		return copy.invalidType;
	}

	async function requestCamera(): Promise<void> {
		if (captureStep !== 'camera' || activeTab !== 'capture') return;
		if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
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

	async function chooseImage(blob: Blob, filename: string): Promise<boolean> {
		const validation = await validateDiagnosisImage(blob);
		if (validation) {
			const message = imageValidationMessage(validation);
			if (captureStep === 'review') {
				qualityError = message;
			} else {
				cameraError = message;
			}
			return false;
		}
		revokePreviewUrl(previewUrl);
		selectedBlob = blob;
		selectedFilename = filename || diagnosisCopy.camera.photoFilename;
		selectedPhotoId = createPhotoId();
		previewUrl = previewUrlForBlob(blob);
		uploadedMediaId = '';
		uploadError = '';
		qualityError = '';
		cameraError = '';
		submissionContext = null;
		captureStep = 'review';
		return true;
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
			const accepted = await chooseImage(blob, diagnosisCopy.camera.photoFilename);
			if (accepted) {
				stopStream();
				permission = 'idle';
			}
		} finally {
			captureBusy = false;
		}
	}

	async function chooseFromGallery(): Promise<void> {
		if (captureBusy || queueing) return;
		try {
			const file = await pickImageFile();
			if (!file) return;
			const accepted = await chooseImage(file, file.name);
			if (accepted) {
				stopStream();
				permission = 'idle';
			}
		} catch {
			cameraError = diagnosisCopy.camera.unavailable;
			permission = 'error';
		}
	}

	function resetCaptureFields(): void {
		createdCase = null;
		activeCaseId = '';
		captureStep = 'camera';
		uploadedMediaId = '';
		uploadError = '';
		qualityError = '';
		permission = 'idle';
		cameraError = '';
		submissionContext = null;
		submitStage = 'uploading';
		selectingCandidateId = '';
		selectCandidateError = '';
		lastSelectedCandidateId = '';
		terminalInvalidatedCaseId = '';
	}

	function startNewPhoto(): void {
		stopStream();
		clearSelectedImage();
		resetCaptureFields();
		activeTab = 'capture';
		navigateDiagnosis('capture');
		void requestCamera();
	}

	function contextParam(key: string): string | null {
		const value = page.url.searchParams.get(key)?.trim();
		return value ? value : null;
	}

	function buildDiagnosisHref(
		view: 'capture' | 'history',
		caseId?: string,
	): string {
		const params = new URLSearchParams();
		for (const key of ['field', 'domain', 'unitId', 'speciesId', 'originConversationId']) {
			const value = contextParam(key);
			if (value) params.set(key, value);
		}
		if (view === 'history') params.set('view', 'history');
		if (caseId) params.set('case', caseId);
		const query = params.toString();
		return query ? `${diagnosisRoutes.diagnosis}?${query}` : diagnosisRoutes.diagnosis;
	}

	function navigateDiagnosis(
		view: 'capture' | 'history',
		caseId?: string,
		options?: { replaceState?: boolean },
	): void {
		const href = buildDiagnosisHref(view, caseId);
		const current = `${page.url.pathname}${page.url.search}`;
		if (current === href) return;
		void goto(href, options);
	}

	function currentSubmissionContext(): SubmissionContext {
		// Unit already carries its domain on the server; send explicit domain only
		// when the user picked a field without linking a production unit.
		const domain =
			!selectedUnitId && contextField ? diagnosisDomainForField(contextField) : undefined;
		return {
			...(selectedUnitId ? { unitId: selectedUnitId } : {}),
			...(selectedSpeciesId ? { speciesId: selectedSpeciesId } : {}),
			...(domain ? { domain } : {}),
			...(initialOriginConversationId
				? { originConversationId: initialOriginConversationId }
				: {}),
		};
	}

	async function queueSelectedPhoto(): Promise<void> {
		if (!selectedBlob) return;
		if (!selectedPhotoId) selectedPhotoId = createPhotoId();
		const photoId = selectedPhotoId;
		const context = submissionContext ?? currentSubmissionContext();
		submissionContext = context;
		const payload: DiagnosisPhotoPayload = {
			kind: 'diagnosis_photo',
			file: selectedBlob,
			filename: selectedFilename,
			purpose: 'DIAGNOSIS_PHOTO',
			...(uploadedMediaId ? { mediaId: uploadedMediaId } : {}),
			...(context.unitId ? { unitId: context.unitId } : {}),
			...(context.speciesId ? { speciesId: context.speciesId } : {}),
			...(context.domain ? { domain: context.domain } : {}),
			...(context.originConversationId
				? { originConversationId: context.originConversationId }
				: {}),
		};
		try {
			const { appOutbox } = await ensureOffline();
			// Stable key per selected image so repeated taps/reloads cannot enqueue duplicates.
			await appOutbox.enqueue({
				clientTurnId: photoId,
				idempotencyKey: `key-${photoId}`,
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
		if (!selectedPhotoId) selectedPhotoId = createPhotoId();
		const photoId = selectedPhotoId;
		const context = submissionContext ?? currentSubmissionContext();
		submissionContext = context;
		uploadError = '';
		qualityError = '';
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
			submitStage = uploadedMediaId ? 'creating' : 'uploading';
			try {
				const { mediaId, diagnosisCase } = await uploadAndCreateDiagnosisCase(api, {
					file: selectedBlob,
					filename: selectedFilename,
					idempotencyKey: `key-${photoId}`,
					...(uploadedMediaId ? { mediaId: uploadedMediaId } : {}),
					...(context.unitId ? { unitId: context.unitId } : {}),
					...(context.speciesId ? { speciesId: context.speciesId } : {}),
					...(context.domain ? { domain: context.domain } : {}),
					...(context.originConversationId
						? { originConversationId: context.originConversationId }
						: {}),
					onMediaUploaded: (id) => {
						uploadedMediaId = id;
						submitStage = 'creating';
					},
				});
				uploadedMediaId = mediaId;
				createdCase = diagnosisCase;
				activeCaseId = diagnosisCase.caseId;
				captureStep = 'case';
				terminalInvalidatedCaseId = '';
				queryClient.setQueryData(
					diagnosisQueryKeys.case(householdId, diagnosisCase.caseId),
					diagnosisCase,
				);
				invalidateDependentQueries();
				navigateDiagnosis('capture', diagnosisCase.caseId, { replaceState: true });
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

	async function selectCandidate(candidateId: string): Promise<void> {
		if (!currentCase || selectingCandidateId) return;
		lastSelectedCandidateId = candidateId;
		selectingCandidateId = candidateId;
		selectCandidateError = '';
		try {
			const updated = await api.selectDiagnosisCandidate(currentCase.caseId, candidateId);
			createdCase = updated;
			queryClient.setQueryData(
				diagnosisQueryKeys.case(householdId, updated.caseId),
				updated,
			);
			invalidateDependentQueries();
		} catch (error) {
			selectCandidateError = apiErrorMessage(error);
		} finally {
			selectingCandidateId = '';
		}
	}

	function retrySelectCandidate(): void {
		if (lastSelectedCandidateId) void selectCandidate(lastSelectedCandidateId);
	}

	function selectTab(next: string): void {
		const tab: DiagnosisTab = next === 'history' ? 'history' : 'capture';
		if (tab === activeTab) return;
		if (tab === 'history') {
			stopStream();
			clearSelectedImage();
			resetCaptureFields();
			activeTab = 'history';
			navigateDiagnosis('history');
			return;
		}
		activeTab = 'capture';
		navigateDiagnosis('capture');
		if (captureStep === 'camera') {
			permission = 'idle';
			void requestCamera();
		}
	}

	function openHistoryCase(caseId: string): void {
		stopStream();
		clearSelectedImage();
		resetCaptureFields();
		activeCaseId = caseId;
		captureStep = 'case';
		activeTab = 'capture';
		permission = 'idle';
		navigateDiagnosis('capture', caseId);
		void queryClient.invalidateQueries({
			queryKey: diagnosisQueryKeys.case(householdId, caseId),
		});
	}

	function syncFromUrl(params: Pick<URLSearchParams, 'get'>): void {
		const nextField =
			normalizeDiagnosisField(params.get('field')) ??
			diagnosisFieldForDomain(params.get('domain'));
		if (nextField) contextField = nextField;
		const caseParam = params.get('case')?.trim() ?? '';
		if (caseParam) {
			if (caseParam !== activeCaseId || captureStep !== 'case' || activeTab !== 'capture') {
				stopStream();
				clearSelectedImage();
				resetCaptureFields();
				activeCaseId = caseParam;
				captureStep = 'case';
				activeTab = 'capture';
				void queryClient.invalidateQueries({
					queryKey: diagnosisQueryKeys.case(householdId, caseParam),
				});
			}
			return;
		}
		if (params.get('view') === 'history') {
			if (
				activeTab !== 'history' ||
				activeCaseId ||
				captureStep !== 'camera' ||
				selectedBlob
			) {
				stopStream();
				clearSelectedImage();
				resetCaptureFields();
				activeTab = 'history';
			}
			return;
		}
		if (activeTab !== 'capture' || activeCaseId || captureStep !== 'camera' || selectedBlob) {
			stopStream();
			clearSelectedImage();
			resetCaptureFields();
			activeTab = 'capture';
			void requestCamera();
		}
	}
</script>

<svelte:head>
	<title>{fieldCopy.metaTitle}</title>
	<meta name="description" content={fieldCopy.metaDescription} />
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
			{#if activeTab === 'capture' && (captureStep === 'camera' || captureStep === 'review')}
				<section
					class="flex flex-col gap-2.5 rounded-card border-[1.5px] border-card-border bg-white p-4"
					aria-label={diagnosisCopy.context.title}
				>
					<header class="flex items-center justify-between gap-2">
						<h2 class="type-card-title m-0 text-ink">{diagnosisCopy.context.title}</h2>
						<Badge tone="info" compact>{fieldCopy.label}</Badge>
					</header>
					{#if unitsLoading && units.length === 0}
						<p role="status" class="m-0 type-caption text-ink-2">
							{diagnosisCopy.context.loading}
						</p>
					{:else}
						<SelectCombobox
							label={diagnosisCopy.context.unitLabel}
							options={unitOptions}
							value={selectedUnitId}
							placeholder={diagnosisCopy.context.unitPlaceholder}
							hint={diagnosisCopy.context.unitHint}
							onchange={handleUnitChange}
						/>
						{#if speciesOptions.length > 1 || selectedSpeciesId}
							<SelectCombobox
								label={diagnosisCopy.context.speciesLabel}
								options={speciesOptions}
								value={selectedSpeciesId}
								placeholder={diagnosisCopy.context.speciesPlaceholder}
								hint={diagnosisCopy.context.speciesHint}
								onchange={handleSpeciesChange}
							/>
						{/if}
					{/if}
					{#if unitsLoadError}
						<p role="alert" class="m-0 type-caption text-red-ink">{unitsLoadError}</p>
					{/if}
					<p class="m-0 type-caption text-ink-2">{diagnosisCopy.context.optionalHint}</p>
				</section>
			{/if}

			{#if activeTab === 'history'}
				<fieldset
					class="m-0 flex min-w-0 flex-wrap items-center gap-2 border-0 p-0"
					aria-label="Lọc lịch sử chẩn đoán theo lĩnh vực"
				>
					<button
						type="button"
						class="min-h-11 rounded-pill border px-3.5 text-14 font-medium {historyDomain ===
						'ALL'
							? 'border-green-500 bg-mint-100 text-green-700'
							: 'border-card-border bg-white text-ink-2'}"
						aria-pressed={historyDomain === 'ALL'}
						onclick={() => (historyDomain = 'ALL')}
					>
						Tất cả
					</button>
					{#each diagnosisDomainOptions as option (option.value)}
						<button
							type="button"
							class="min-h-11 rounded-pill border px-3.5 text-14 font-medium {historyDomain ===
							option.value
								? 'border-green-500 bg-mint-100 text-green-700'
								: 'border-card-border bg-white text-ink-2'}"
							aria-pressed={historyDomain === option.value}
							onclick={() => (historyDomain = option.value)}
						>
							{option.label}
						</button>
					{/each}
				</fieldset>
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
				{:else if visibleHistoryItems.length === 0}
					<EmptyState
						title={diagnosisCopy.history.emptyTitle}
						description={diagnosisCopy.history.emptyDescription}
					/>
				{:else}
					<div class="flex flex-col gap-2.5">
						{#each visibleHistoryItems as item (item.caseId)}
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
							<DiagnosisSources
								diagnosisCase={currentCase}
								selectingCandidateId={selectingCandidateId || null}
								selectError={selectCandidateError}
								onSelect={(candidateId) => void selectCandidate(candidateId)}
								onRetrySelect={retrySelectCandidate}
							/>
							{#key currentCase.caseId}
								<DiagnosisFeedbackCard
									caseId={currentCase.caseId}
									onSubmitted={invalidateDependentQueries}
								/>
							{/key}
						{:else}
							<EmptyState
								title={diagnosisCopy.completedEmpty.title}
								description={diagnosisCopy.completedEmpty.description}
								actionLabel={diagnosisCopy.result.newPhoto}
								onAction={startNewPhoto}
							/>
							{#if currentCase.disclaimer}
								<p class="m-0 type-caption text-ink-2">{currentCase.disclaimer}</p>
							{/if}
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
							{#if currentCase.disclaimer}
								<p class="m-0 type-caption text-ink-2">{currentCase.disclaimer}</p>
							{/if}
						</article>
					{:else if currentStatus === 'FAILED'}
						<ErrorState
							title={diagnosisCopy.failed.title}
							description={failedDetail}
							actionLabel={diagnosisCopy.failed.newPhoto}
							onAction={startNewPhoto}
						/>
						{#if currentCase.disclaimer}
							<p class="m-0 type-caption text-ink-2">{currentCase.disclaimer}</p>
						{/if}
					{:else}
						<div class="flex flex-col gap-3">
							<PhotoAnalysisProgress
								activeStep={analysisStep}
								previewUrl={previewUrl || undefined}
								previewAlt={fieldCopy.previewAlt}
							/>
							<p role="status" class="m-0 text-center text-15 text-ink-2">
								{analyzingCopy}
							</p>
							{#if currentStatus}
								<div class="flex justify-center">
									<Badge tone="info" compact>{statusLabel}</Badge>
								</div>
							{/if}
						</div>
					{/if}
					{#if currentStatus === 'COMPLETED' || currentStatus === 'NEEDS_RETAKE' || currentStatus === 'FAILED'}
						<div class="flex flex-col gap-1.5">
							<ButtonLink href={farmHref} variant="tonal-green" size="m" full>
								{diagnosisCopy.result.farmCta}
							</ButtonLink>
							<p class="m-0 type-caption text-ink-2">{diagnosisCopy.result.farmCtaHint}</p>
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
							<h2 class="type-card-title m-0 text-ink">
								{diagnosisCopy.offline.queueTitle}
							</h2>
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
												{item.failed
													? diagnosisCopy.offline.failed
													: diagnosisCopy.offline.pending}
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
						previewAlt={fieldCopy.previewAlt}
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
				<ImageQualityHint
					previewUrl={previewUrl}
					previewAlt={fieldCopy.previewAlt}
					issues={[]}
					error={qualityError || undefined}
					disabled={captureBusy || queueing}
					onRetake={startNewPhoto}
					onConfirm={() => void submitSelectedImage()}
					onGallery={() => void chooseFromGallery()}
				/>
			{:else}
				<section class="flex flex-col gap-3">
					<header class="flex flex-col gap-1 px-1">
						<h2 class="type-section m-0 text-ink">{fieldCopy.cameraTitle}</h2>
						<p class="m-0 type-caption text-ink-2">{fieldCopy.cameraHint}</p>
					</header>
					<CameraCaptureOverlay
						mode="diagnosis"
						title={fieldCopy.cameraTitle}
						hint={fieldCopy.cameraHint}
						previewAlt={fieldCopy.previewAlt}
						parts={fieldCopy.guideParts}
						permission={permission}
						errorMessage={cameraError || undefined}
						stream={stream}
						busy={captureBusy || queueing}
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
