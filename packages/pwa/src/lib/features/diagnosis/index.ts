/**
 * Public gateway for the diagnosis feature (P0.4 real photo diagnosis flow).
 * External code imports only from this file, never from internal paths.
 */
export { default as DiagnosisRetakeNotice } from './components/diagnosis-retake-notice.svelte';
export { default as DiagnosisScreen } from './components/diagnosis-screen.svelte';
export {
	type DiagnosisField,
	type DiagnosisSubjectDomain,
	diagnosisCopy,
	diagnosisDomainCopy,
	diagnosisDomainForField,
	diagnosisDomainOptions,
	diagnosisFieldCopy,
	diagnosisRoutes,
	diagnosisTabs,
} from './constants';
export {
	captureFrameFromStream,
	type DiagnosisImageValidationError,
	imageValidationMessage,
	MAX_DIAGNOSIS_IMAGE_BYTES,
	pickCapturedImageFile,
	pickImageFile,
	previewUrlForBlob,
	revokePreviewUrl,
	validateDiagnosisImage,
} from './media';
export {
	candidateSourceLabel,
	caseVersionSummary,
	confidencePercent,
	diagnosisCaseStatusLabel,
	diagnosisFieldForDomain,
	diagnosisProcessingMessage,
	diagnosisResultFromCase,
	diagnosisSpeechText,
	failureMessageForCase,
	historyItemFromCase,
	isTerminalDiagnosisStatus,
	mapDiagnosisSeverity,
	normalizeDiagnosisField,
	qualityFlagLabels,
	type RetakeView,
	retakeViewForCase,
	shouldPollDiagnosisCase,
	sortedCandidates,
} from './model';
export {
	diagnosisCaseQueryOptions,
	diagnosisHistoryQueryOptions,
	diagnosisMediaSignedUrlQueryOptions,
	diagnosisQueryKeys,
} from './queries';
