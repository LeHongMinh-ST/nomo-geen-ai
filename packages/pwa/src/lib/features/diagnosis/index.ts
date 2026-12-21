/**
 * Public gateway for the diagnosis feature (P0.4 real photo diagnosis flow).
 * External code imports only from this file, never from internal paths.
 */
export { default as DiagnosisScreen } from './components/diagnosis-screen.svelte';
export {
	type DiagnosisSubjectDomain,
	diagnosisCopy,
	diagnosisDomainCopy,
	diagnosisDomainOptions,
	diagnosisRoutes,
	diagnosisTabs,
} from './constants';
export {
	captureFrameFromStream,
	pickCapturedImageFile,
	pickImageFile,
	previewUrlForBlob,
	revokePreviewUrl,
} from './media';
export {
	candidateSourceLabel,
	caseVersionSummary,
	confidencePercent,
	diagnosisCaseStatusLabel,
	diagnosisResultFromCase,
	failureMessageForCase,
	historyItemFromCase,
	isTerminalDiagnosisStatus,
	mapDiagnosisSeverity,
	qualityFlagLabels,
	retakeGuidanceForCase,
	shouldPollDiagnosisCase,
	sortedCandidates,
} from './model';
export {
	diagnosisCaseQueryOptions,
	diagnosisHistoryQueryOptions,
	diagnosisQueryKeys,
} from './queries';
