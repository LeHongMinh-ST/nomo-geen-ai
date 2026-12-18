import type { CreateCaptureSessionRequest, SubmitCaptureTurnRequest } from '#lib/kernel/api/types';

export interface CaptureTurnPayload {
	kind: 'capture_turn';
	input: SubmitCaptureTurnRequest;
	context: CreateCaptureSessionRequest;
}

export interface VoiceAudioPayload {
	kind: 'voice_audio';
	audio: Blob;
	input: SubmitCaptureTurnRequest;
	context: CreateCaptureSessionRequest;
}

export interface CaptureConfirmPayload {
	kind: 'capture_confirm';
	draftVersion: number;
}

export interface DiagnosisPhotoPayload {
	kind: 'diagnosis_photo';
	file: Blob;
	filename: string;
	purpose: 'DIAGNOSIS_PHOTO';
	mediaId?: string;
	caseId?: string;
	unitId?: string;
	originConversationId?: string;
	/** AI Center scans create a conversation first when none exists yet. */
	linkConversation?: boolean;
}

export type OutboxPayload =
	CaptureTurnPayload | VoiceAudioPayload | CaptureConfirmPayload | DiagnosisPhotoPayload;

export function outboxPayloadKind(payload: unknown): OutboxPayload['kind'] | undefined {
	if (!payload || typeof payload !== 'object' || !('kind' in payload)) return undefined;
	const { kind } = payload;
	if (
		kind === 'capture_turn' ||
		kind === 'voice_audio' ||
		kind === 'capture_confirm' ||
		kind === 'diagnosis_photo'
	) {
		return kind;
	}
	return undefined;
}

export function isCaptureOutboxPayload(payload: unknown): boolean {
	const kind = outboxPayloadKind(payload);
	return kind === 'capture_turn' || kind === 'voice_audio' || kind === 'capture_confirm';
}
