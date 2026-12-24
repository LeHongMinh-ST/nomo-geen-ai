import type { DiagnosisResult, DiagnosisSeverity } from '#lib/features/camera';
import type {
	DiagnosisCandidateApi,
	DiagnosisCaseResponse,
	DiagnosisQualityApi,
} from '#lib/kernel/api';
import { formatTimeLabel } from '#lib/utils/time';
import {
	type DiagnosisField,
	diagnosisCopy,
	diagnosisDomainForField,
	diagnosisErrorMessages,
} from './constants';

export type DiagnosisTone = 'safe' | 'warn' | 'danger' | 'info';

export interface DiagnosisHistoryItem {
	caseId: string;
	status: string;
	statusLabel: string;
	subjectDomain: string;
	title: string;
	subtitle: string;
	timeLabel: string;
	tone: DiagnosisTone;
}

const TERMINAL_STATUSES = new Set(['COMPLETED', 'NEEDS_RETAKE', 'FAILED']);
const FIELD_ALIASES: Record<string, DiagnosisField> = {
	crop: 'crop',
	'crop-plant': 'crop',
	'trong-trot': 'crop',
	'cay-trong': 'crop',
	livestock: 'livestock',
	'chan-nuoi': 'livestock',
	aqua: 'aquaculture',
	aquaculture: 'aquaculture',
	'thuy-san': 'aquaculture',
	thuysan: 'aquaculture',
};
const DOMAIN_FIELDS: Record<string, DiagnosisField> = {
	CROP: 'crop',
	LIVESTOCK: 'livestock',
	AQUA: 'aquaculture',
};

/** Normalize `?field=` or a unit domain onto the three-domain UI context. */
export function normalizeDiagnosisField(value: string | null | undefined): DiagnosisField | null {
	const normalized = (value ?? '').trim().toLowerCase();
	return FIELD_ALIASES[normalized] ?? null;
}

export function diagnosisFieldForDomain(domain: string | null | undefined): DiagnosisField | null {
	return DOMAIN_FIELDS[(domain ?? '').trim().toUpperCase()] ?? null;
}

export function diagnosisProcessingMessage(status: string | null | undefined): string {
	const normalized = (status ?? '').toUpperCase();
	const messages: Record<string, string> = diagnosisCopy.processing.statuses;
	return messages[normalized] ?? diagnosisCopy.processing.analyzing;
}

export function isTerminalDiagnosisStatus(status: string | null | undefined): boolean {
	return Boolean(status && TERMINAL_STATUSES.has(status.toUpperCase()));
}

export function shouldPollDiagnosisCase(status: string | null | undefined): boolean {
	if (!status) return true;
	return !isTerminalDiagnosisStatus(status);
}

export function diagnosisCaseStatusLabel(status: string | null | undefined): string {
	const normalized = (status ?? '').toUpperCase();
	const labels = diagnosisCopy.history.status as Record<string, string>;
	if (normalized && labels[normalized]) return labels[normalized];
	return diagnosisCopy.history.status.default;
}

/** Backend candidate confidence is 0–1; UI renders a clamped whole percentage. */
export function confidencePercent(confidence: number): number {
	if (!Number.isFinite(confidence)) return 0;
	return Math.round(Math.min(100, Math.max(0, confidence * 100)));
}

export function mapDiagnosisSeverity(value: string | null | undefined): DiagnosisSeverity {
	switch ((value ?? '').trim().toUpperCase()) {
		case 'HIGH':
			return 'high';
		case 'MEDIUM':
			return 'medium';
		default:
			return 'low';
	}
}

/** Human-readable origin for a candidate; internal profile/advice IDs stay out of UI copy. */
export function candidateSourceLabel(candidate: DiagnosisCandidateApi): string {
	const parts = ['hồ sơ đã duyệt'];
	if (candidate.knowledgeVersion !== null) {
		parts.push(`phiên bản ${candidate.knowledgeVersion}`);
	}
	return `${diagnosisCopy.result.candidateSource}: ${parts.join(' · ')}`;
}

/** Version metadata of the backend analysis run; never fabricated client-side. */
export function caseVersionSummary(diagnosisCase: DiagnosisCaseResponse): string {
	const parts: string[] = [];
	if (diagnosisCase.modelVersion) parts.push(`Mô hình ${diagnosisCase.modelVersion}`);
	if (diagnosisCase.kbVersion && diagnosisCase.kbVersion !== 'none') {
		parts.push(`Tri thức ${diagnosisCase.kbVersion}`);
	}
	if (diagnosisCase.policyVersion) parts.push(`Chính sách ${diagnosisCase.policyVersion}`);
	return parts.join(' · ');
}

export function sortedCandidates(diagnosisCase: DiagnosisCaseResponse): DiagnosisCandidateApi[] {
	return [...diagnosisCase.candidates].sort(
		(a, b) => a.rank - b.rank || b.confidence - a.confidence,
	);
}

/** Map backend candidates onto the shared DiagnosisResultCard view model. */
export function diagnosisResultFromCase(
	diagnosisCase: DiagnosisCaseResponse,
): DiagnosisResult | null {
	const candidates = sortedCandidates(diagnosisCase);
	const selected = diagnosisCase.selectedCandidateId
		? candidates.find((candidate) => candidate.candidateId === diagnosisCase.selectedCandidateId)
		: undefined;
	const primary = selected ?? candidates[0];
	if (!primary) return null;
	return {
		name: primary.label || 'Chưa rõ tên',
		confidence: confidencePercent(primary.confidence),
		severity: mapDiagnosisSeverity(primary.severity),
		symptoms: primary.observedSymptoms ?? [],
		measures: [],
		possibilities: candidates
			.filter((candidate) => candidate.candidateId !== primary.candidateId)
			.map((candidate) => ({
				id: candidate.candidateId,
				name: candidate.label || 'Chưa rõ tên',
				confidence: confidencePercent(candidate.confidence),
				note: candidateSourceLabel(candidate),
			})),
		disclaimer: diagnosisCase.disclaimer || undefined,
	};
}

export interface RetakeView {
	title: string;
	statusLabel: string;
	guidance: string;
	button: string;
	observation?: { seen: string; possibleCauses: string[] };
	webSuggestion?: {
		text: string;
		citations: Array<{ title: string; url: string }>;
	};
}

/** Only a blurry photo asks for a retake; the other reasons say what was wrong instead. */
export function retakeViewForCase(diagnosisCase: DiagnosisCaseResponse): RetakeView {
	const copy = diagnosisCopy.retake;
	const quality = diagnosisCase.quality;
	const issue = quality?.issue;
	const guidance = quality?.retakeGuidance?.trim();
	if (issue === 'UNCLEAR' || quality?.acceptable === false) {
		return {
			title: copy.title,
			statusLabel: diagnosisCopy.history.status.NEEDS_RETAKE,
			guidance: guidance || copy.guidanceDefault,
			button: copy.retakeButton,
		};
	}
	// Without a reason, do not blame the photo: it did pass the quality check.
	const field = diagnosisFieldForDomain(diagnosisCase.subjectDomain);
	const domain = field ? diagnosisDomainForField(field) : null;
	const notSubject = domain ? copy.notSubject[domain] : copy.issues.NOT_SUBJECT;
	const { title, status } =
		issue === 'NOT_SUBJECT' ? notSubject : issue ? copy.issues[issue] : copy.unknown;
	const fallbackGuidance =
		issue === 'NOT_SUBJECT'
			? notSubject.guidance
			: domain
				? copy.unknown.guidanceByDomain[domain]
				: copy.unknown.guidance;
	return {
		title,
		statusLabel: status,
		guidance: guidance || fallbackGuidance,
		button: copy.otherPhotoButton,
		...(quality?.observation ? { observation: quality.observation } : {}),
		...(quality?.webSuggestion ? { webSuggestion: quality.webSuggestion } : {}),
	};
}

export function qualityFlagLabels(quality: DiagnosisQualityApi | null): string[] {
	const flags = quality?.flags ?? [];
	const labels = diagnosisCopy.retake.flags as Record<string, string>;
	return flags.map((flag) => labels[flag] ?? flag);
}

export function failureMessageForCase(diagnosisCase: DiagnosisCaseResponse): string {
	const code = diagnosisCase.errorCode ?? '';
	return diagnosisErrorMessages[code] ?? diagnosisCopy.failed.defaultDetail;
}

/** Kết quả ca chẩn đoán dưới dạng câu để đọc; rỗng khi còn đang phân tích. */
export function diagnosisSpeechText(diagnosisCase: DiagnosisCaseResponse): string {
	const status = (diagnosisCase.status ?? '').toUpperCase();
	if (status === 'NEEDS_RETAKE') {
		const { title, guidance, observation } = retakeViewForCase(diagnosisCase);
		const copy = diagnosisCopy.retake.observation;
		return [
			title,
			guidance,
			observation ? `${copy.title}, ${copy.badge}: ${observation.seen}` : '',
			observation?.possibleCauses.length
				? `${copy.causes} ${observation.possibleCauses.join(', ')}`
				: '',
		]
			.filter(Boolean)
			.map((sentence) => sentence.replace(/\.$/, ''))
			.join('. ');
	}
	if (status === 'FAILED') {
		return `${diagnosisCopy.failed.title}. ${failureMessageForCase(diagnosisCase)}`;
	}
	if (status !== 'COMPLETED') return '';
	const result = diagnosisResultFromCase(diagnosisCase);
	if (!result) return diagnosisCopy.completedEmpty.description;
	return [
		`Ảnh nghi ${result.name}, độ tin cậy ${result.confidence} phần trăm`,
		result.symptoms.length > 0 ? `Dấu hiệu ghi nhận: ${result.symptoms.join(', ')}` : '',
		result.disclaimer ?? '',
	]
		.filter(Boolean)
		.join('. ');
}

export function historyItemFromCase(
	diagnosisCase: DiagnosisCaseResponse,
	now = new Date(),
): DiagnosisHistoryItem {
	const status = (diagnosisCase.status ?? '').toUpperCase();
	const statusLabel = diagnosisCaseStatusLabel(status);
	const timeLabel = formatTimeLabel(diagnosisCase.createdAt, now);
	const candidates = sortedCandidates(diagnosisCase);
	const top = candidates[0];

	if (status === 'COMPLETED' && top) {
		return {
			caseId: diagnosisCase.caseId,
			status,
			statusLabel,
			subjectDomain: diagnosisCase.subjectDomain,
			title: top.label || 'Chưa rõ tên',
			subtitle: `Tin cậy ${confidencePercent(top.confidence)}%`,
			timeLabel,
			tone: 'safe',
		};
	}

	if (status === 'COMPLETED') {
		return {
			caseId: diagnosisCase.caseId,
			status,
			statusLabel,
			subjectDomain: diagnosisCase.subjectDomain,
			title: statusLabel,
			subtitle: diagnosisCopy.history.summary.completedEmpty,
			timeLabel,
			tone: 'info',
		};
	}

	if (status === 'NEEDS_RETAKE') {
		const retake = retakeViewForCase(diagnosisCase);
		return {
			caseId: diagnosisCase.caseId,
			status,
			statusLabel: retake.statusLabel,
			subjectDomain: diagnosisCase.subjectDomain,
			title: retake.title,
			subtitle: diagnosisCase.quality?.issue
				? (retake.observation?.seen ?? retake.guidance)
				: diagnosisCopy.history.summary.retake,
			timeLabel,
			tone: 'warn',
		};
	}

	if (status === 'FAILED') {
		return {
			caseId: diagnosisCase.caseId,
			status,
			statusLabel,
			subjectDomain: diagnosisCase.subjectDomain,
			title: diagnosisCopy.failed.title,
			subtitle: diagnosisCopy.history.summary.failed,
			timeLabel,
			tone: 'danger',
		};
	}

	return {
		caseId: diagnosisCase.caseId,
		status,
		statusLabel,
		subjectDomain: diagnosisCase.subjectDomain,
		title: statusLabel,
		subtitle: diagnosisCopy.history.summary.analyzing,
		timeLabel,
		tone: 'info',
	};
}
