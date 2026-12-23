import { describe, expect, it } from 'vitest';
import type { DiagnosisCaseResponse } from '#lib/kernel/api';
import {
	diagnosisResultFromCase,
	diagnosisSpeechText,
	historyItemFromCase,
	isTerminalDiagnosisStatus,
	shouldPollDiagnosisCase,
} from '../model';
import { diagnosisCaseQueryOptions } from '../queries';

function makeCase(overrides: Partial<DiagnosisCaseResponse> = {}): DiagnosisCaseResponse {
	return {
		caseId: 'case-1',
		status: 'COMPLETED',
		subjectDomain: 'CROP',
		unitId: null,
		siteId: null,
		speciesId: null,
		originConversationId: null,
		selectedCandidateId: null,
		mediaIds: ['media-1'],
		quality: { score: 0.85, acceptable: true, flags: [] },
		candidates: [
			{
				candidateId: 'cand-1',
				profileId: 'profile-1',
				knowledgeVersion: 2,
				label: 'Sâu tơ',
				confidence: 0.86,
				severity: 'MEDIUM',
				observedSymptoms: ['Lá bị ăn thủng'],
				adviceRefs: ['profile-1'],
				chemicalAllowed: false,
				rank: 1,
			},
			{
				candidateId: 'cand-2',
				profileId: 'profile-2',
				knowledgeVersion: 1,
				label: 'Đốm vòng',
				confidence: 0.41,
				severity: 'LOW',
				observedSymptoms: [],
				adviceRefs: ['profile-2'],
				chemicalAllowed: false,
				rank: 2,
			},
		],
		disclaimer: 'Kết quả từ AI mang tính tham khảo. Đọc kỹ nhãn thuốc trước khi dùng.',
		disclaimerVersion: 'mvp1.disclaimer.1',
		modelVersion: 'vision-v1',
		kbVersion: 'profile-1@2|profile-2@1',
		policyVersion: 'confidence.mvp1.1',
		errorCode: null,
		createdAt: '2026-12-17T03:00:00.000Z',
		completedAt: '2026-12-17T03:00:05.000Z',
		...overrides,
	};
}

describe('diagnosis model', () => {
	it('polls only while the backend case is non-terminal', () => {
		expect(isTerminalDiagnosisStatus('COMPLETED')).toBe(true);
		expect(isTerminalDiagnosisStatus('NEEDS_RETAKE')).toBe(true);
		expect(isTerminalDiagnosisStatus('FAILED')).toBe(true);
		expect(isTerminalDiagnosisStatus('ANALYZING')).toBe(false);
		expect(shouldPollDiagnosisCase(undefined)).toBe(true);
		expect(shouldPollDiagnosisCase('ANALYZING')).toBe(true);
		expect(shouldPollDiagnosisCase('COMPLETED')).toBe(false);
	});

	it('maps backend candidates into the result card view model with confidence, source and disclaimer', () => {
		const result = diagnosisResultFromCase(makeCase());
		expect(result).not.toBeNull();
		expect(result?.name).toBe('Sâu tơ');
		expect(result?.confidence).toBe(86);
		expect(result?.severity).toBe('medium');
		expect(result?.symptoms).toEqual(['Lá bị ăn thủng']);
		expect(result?.possibilities).toEqual([
			{
				id: 'cand-2',
				name: 'Đốm vòng',
				confidence: 41,
				note: 'Nguồn: hồ sơ đã duyệt · phiên bản 1',
			},
		]);
		expect(result?.disclaimer).toBe(
			'Kết quả từ AI mang tính tham khảo. Đọc kỹ nhãn thuốc trước khi dùng.',
		);
		expect(result?.measures).toEqual([]);
	});

	it('returns null when a completed case has no candidates', () => {
		expect(diagnosisResultFromCase(makeCase({ candidates: [] }))).toBeNull();
	});

	it('stops automatic polling after a query error and on terminal data', () => {
		const options = diagnosisCaseQueryOptions('hh-test', 'case-1', 1000);
		expect(options.refetchOnWindowFocus).toBe(true);
		const interval = options.refetchInterval as unknown as (query: {
			state: { status: string; data?: DiagnosisCaseResponse };
		}) => number | false | undefined;
		expect(interval({ state: { status: 'error', data: makeCase({ status: 'ANALYZING' }) } })).toBe(
			false,
		);
		expect(interval({ state: { status: 'error' } })).toBe(false);
		expect(
			interval({ state: { status: 'success', data: makeCase({ status: 'ANALYZING' }) } }),
		).toBe(1000);
		expect(
			interval({ state: { status: 'success', data: makeCase({ status: 'QUALITY_CHECK' }) } }),
		).toBe(1000);
		expect(interval({ state: { status: 'success', data: makeCase() } })).toBe(false);
	});

	it('uses the selected candidate as the primary view model result', () => {
		const result = diagnosisResultFromCase(makeCase({ selectedCandidateId: 'cand-2' }));
		expect(result?.name).toBe('Đốm vòng');
		expect(result?.confidence).toBe(41);
		expect(result?.possibilities?.map((item) => item.name)).toEqual(['Sâu tơ']);
	});

	it('maps history items by status with backend time labels', () => {
		const now = new Date('2026-12-17T04:00:00.000Z');
		const completed = historyItemFromCase(makeCase(), now);
		expect(completed).toMatchObject({
			title: 'Sâu tơ',
			subtitle: 'Tin cậy 86%',
			statusLabel: 'Đã có kết quả',
			tone: 'safe',
		});
		expect(completed.timeLabel).toContain('Hôm nay');

		const retake = historyItemFromCase(
			makeCase({
				status: 'NEEDS_RETAKE',
				candidates: [],
				quality: { acceptable: false, flags: ['TOO_SMALL'] },
			}),
			now,
		);
		expect(retake).toMatchObject({
			title: 'Cần chụp lại ảnh',
			statusLabel: 'Cần chụp lại',
			tone: 'warn',
		});

		const outside = makeCase({
			status: 'NEEDS_RETAKE',
			candidates: [],
			quality: {
				acceptable: true,
				flags: [],
				issue: 'OUT_OF_CATALOG',
				retakeGuidance: 'Bạn không cần chụp lại.',
				observation: { seen: 'Lá cháy mép nâu.', possibleCauses: ['Thiếu nước', 'Cháy nắng'] },
			},
		});
		expect(historyItemFromCase(outside, now)).toMatchObject({
			title: 'Chưa rõ bệnh',
			statusLabel: 'Đã xem ảnh',
			subtitle: 'Lá cháy mép nâu.',
		});
		expect(diagnosisSpeechText(outside)).toBe(
			'Chưa rõ bệnh. Bạn không cần chụp lại. Dấu hiệu trong ảnh, AI nhận xét, chỉ để tham khảo: Lá cháy mép nâu. Nguyên nhân có thể: Thiếu nước, Cháy nắng',
		);

		const notSubject = makeCase({
			status: 'NEEDS_RETAKE',
			candidates: [],
			quality: { acceptable: true, flags: [], issue: 'NOT_SUBJECT' },
		});
		expect(historyItemFromCase(notSubject, now)).toMatchObject({
			title: 'Chưa thấy cây trồng',
			statusLabel: 'Không có cây trồng',
			subtitle: 'Trong ảnh không thấy cây trồng. Bạn chụp thẳng vào cây trồng cần xem nhé.',
		});
		expect(historyItemFromCase({ ...notSubject, subjectDomain: 'LIVESTOCK' }, now)).toMatchObject({
			title: 'Chưa thấy vật nuôi',
			statusLabel: 'Không có vật nuôi',
		});
		expect(historyItemFromCase({ ...notSubject, subjectDomain: 'AQUA' }, now)).toMatchObject({
			title: 'Chưa thấy thuỷ sản',
			statusLabel: 'Không có thuỷ sản',
		});
		// No reason given and the photo passed the quality check: do not call it blurry.
		const unknown = makeCase({
			status: 'NEEDS_RETAKE',
			candidates: [],
			quality: { acceptable: true, flags: [] },
		});
		expect(historyItemFromCase(unknown, now).title).toBe('Chưa nhận diện được ảnh');

		const analyzing = historyItemFromCase(makeCase({ status: 'ANALYZING', candidates: [] }), now);
		expect(analyzing).toMatchObject({
			title: 'Đang phân tích',
			subtitle: 'AI đang phân tích ảnh.',
			tone: 'info',
		});

		const failed = historyItemFromCase(
			makeCase({
				status: 'FAILED',
				candidates: [],
				errorCode: 'VISION_PROVIDER_UNAVAILABLE',
			}),
			now,
		);
		expect(failed).toMatchObject({
			title: 'Chưa phân tích được ảnh',
			statusLabel: 'Chưa phân tích được',
			tone: 'danger',
		});

		const completedEmpty = historyItemFromCase(
			makeCase({ status: 'COMPLETED', candidates: [] }),
			now,
		);
		expect(completedEmpty).toMatchObject({
			statusLabel: 'Đã có kết quả',
			subtitle: 'Đã xem ảnh nhưng chưa biết là bệnh gì.',
			tone: 'info',
		});
	});
});
