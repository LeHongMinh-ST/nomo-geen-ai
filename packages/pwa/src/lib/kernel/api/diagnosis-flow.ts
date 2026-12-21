import type { ApiClient } from './client';
import type { DiagnosisCaseResponse, MediaAssetResponse } from './types';

export interface DiagnosisSubmissionInput {
	file: Blob;
	filename: string;
	/** Stable per selected photo; reused on every retry and outbox drain. */
	idempotencyKey: string;
	/** Present after upload succeeded; retries must not upload the photo again. */
	mediaId?: string;
	unitId?: string;
	speciesId?: string;
	domain?: 'CROP' | 'LIVESTOCK' | 'AQUA';
	originConversationId?: string;
	onMediaUploaded?: (mediaId: string, asset: MediaAssetResponse) => void | Promise<void>;
}

export interface DiagnosisSubmissionResult {
	mediaId: string;
	diagnosisCase: DiagnosisCaseResponse;
}

type DiagnosisClient = Pick<ApiClient, 'uploadMediaAsset' | 'createDiagnosisCase'>;

/**
 * Single upload → create contract for the photo diagnosis flow.
 * Uploads only when no mediaId exists yet, then creates the case with the
 * caller's stable idempotency key and optional household/unit context.
 */
export async function uploadAndCreateDiagnosisCase(
	client: DiagnosisClient,
	input: DiagnosisSubmissionInput,
): Promise<DiagnosisSubmissionResult> {
	let mediaId = input.mediaId;
	if (!mediaId) {
		const uploaded = await client.uploadMediaAsset(input.file, input.filename, 'DIAGNOSIS_PHOTO');
		mediaId = uploaded.mediaId;
		await input.onMediaUploaded?.(mediaId, uploaded);
	}
	const diagnosisCase = await client.createDiagnosisCase({
		mediaIds: [mediaId],
		...(input.unitId ? { unitId: input.unitId } : {}),
		...(input.speciesId ? { speciesId: input.speciesId } : {}),
		...(input.domain ? { domain: input.domain } : {}),
		...(input.originConversationId ? { originConversationId: input.originConversationId } : {}),
		idempotencyKey: input.idempotencyKey,
	});
	return { mediaId, diagnosisCase };
}
