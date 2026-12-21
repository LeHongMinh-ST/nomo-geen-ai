import { describe, expect, it, vi } from 'vitest';
import { uploadAndCreateDiagnosisCase } from '../diagnosis-flow';
import type { DiagnosisCaseResponse, MediaAssetResponse } from '../types';

const mediaAsset: MediaAssetResponse = {
	mediaId: 'media-1',
	purpose: 'DIAGNOSIS_PHOTO',
	mime: 'image/jpeg',
	sizeBytes: 42_000,
	checksum: 'a'.repeat(64),
	originalName: 'leaf.jpg',
	status: 'READY',
	ttlAt: null,
	createdAt: '2026-12-17T03:00:00.000Z',
};

const diagnosisCase = {
	caseId: 'case-1',
	status: 'ANALYZING',
	subjectDomain: 'CROP',
	unitId: 'unit-1',
	siteId: null,
	speciesId: 'CROP_CABBAGE_SWEET',
	originConversationId: 'conv-1',
	selectedCandidateId: null,
	mediaIds: ['media-1'],
	quality: null,
	candidates: [],
	disclaimer: 'Tham khảo',
	disclaimerVersion: null,
	modelVersion: null,
	kbVersion: null,
	policyVersion: null,
	errorCode: null,
	createdAt: '2026-12-17T03:00:00.000Z',
	completedAt: null,
} satisfies DiagnosisCaseResponse;

describe('uploadAndCreateDiagnosisCase', () => {
	it('uploads once, forwards context/idempotency and reports the uploaded mediaId', async () => {
		const uploaded: string[] = [];
		const client = {
			uploadMediaAsset: vi.fn().mockResolvedValue(mediaAsset),
			createDiagnosisCase: vi.fn().mockResolvedValue(diagnosisCase),
		};
		const file = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
		const result = await uploadAndCreateDiagnosisCase(client, {
			file,
			filename: 'leaf.jpg',
			idempotencyKey: 'key-photo-1',
			unitId: 'unit-1',
			speciesId: 'CROP_CABBAGE_SWEET',
			originConversationId: 'conv-1',
			onMediaUploaded: (mediaId) => {
				uploaded.push(mediaId);
			},
		});
		expect(client.uploadMediaAsset).toHaveBeenCalledWith(file, 'leaf.jpg', 'DIAGNOSIS_PHOTO');
		expect(client.createDiagnosisCase).toHaveBeenCalledWith({
			mediaIds: ['media-1'],
			unitId: 'unit-1',
			speciesId: 'CROP_CABBAGE_SWEET',
			originConversationId: 'conv-1',
			idempotencyKey: 'key-photo-1',
		});
		expect(uploaded).toEqual(['media-1']);
		expect(result).toEqual({ mediaId: 'media-1', diagnosisCase });
	});

	it('skips upload and keeps the same idempotency key when mediaId is already present', async () => {
		const client = {
			uploadMediaAsset: vi.fn(),
			createDiagnosisCase: vi.fn().mockResolvedValue(diagnosisCase),
		};
		await uploadAndCreateDiagnosisCase(client, {
			file: new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' }),
			filename: 'leaf.jpg',
			idempotencyKey: 'key-photo-1',
			mediaId: 'media-1',
		});
		expect(client.uploadMediaAsset).not.toHaveBeenCalled();
		expect(client.createDiagnosisCase).toHaveBeenCalledWith({
			mediaIds: ['media-1'],
			idempotencyKey: 'key-photo-1',
		});
	});
});
