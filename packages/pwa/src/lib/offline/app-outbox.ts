import { type ApiClient, api } from '#lib/kernel/api';
import {
	createDexieOutboxStore,
	createMemoryOutboxStore,
	createOutbox,
	type OutboxHandler,
	type OutboxHandlerContext,
	type OutboxService,
	type OutboxStore,
} from './outbox.svelte';
import type { OutboxItem } from './outbox-model';
import type {
	CaptureConfirmPayload,
	CaptureTurnPayload,
	DiagnosisPhotoPayload,
	VoiceAudioPayload,
} from './outbox-payloads';

export interface AppOutboxOptions {
	store?: OutboxStore;
	isOnline?: () => boolean;
	autoDrain?: boolean;
}

async function ensureCaptureSession(
	client: ApiClient,
	item: OutboxItem,
	context: CaptureTurnPayload['context'],
	ctx: OutboxHandlerContext,
): Promise<string> {
	if (item.sessionId) return item.sessionId;
	const created = await client.createCaptureSession(context ?? { screen: 'voice' });
	await ctx.update({ sessionId: created.sessionId });
	return created.sessionId;
}

async function handleCaptureTurn(
	client: ApiClient,
	payload: CaptureTurnPayload,
	item: OutboxItem,
	ctx: OutboxHandlerContext,
): Promise<unknown> {
	const sessionId = await ensureCaptureSession(client, item, payload.context, ctx);
	return client.submitCaptureTurn(sessionId, {
		...payload.input,
		clientTurnId: payload.input.clientTurnId ?? item.clientTurnId,
	});
}

async function handleVoiceAudio(
	client: ApiClient,
	payload: VoiceAudioPayload,
	item: OutboxItem,
	ctx: OutboxHandlerContext,
): Promise<unknown> {
	const transcribed = await client.transcribeAudio(payload.audio);
	const sessionId = await ensureCaptureSession(client, item, payload.context, ctx);
	return client.submitCaptureTurn(sessionId, {
		...payload.input,
		clientTurnId: payload.input.clientTurnId ?? item.clientTurnId,
		transcript: transcribed.transcript,
	});
}

async function handleCaptureConfirm(
	client: ApiClient,
	payload: CaptureConfirmPayload,
	item: OutboxItem,
): Promise<unknown> {
	if (!item.sessionId) throw new Error('Thiếu phiên nhập liệu để xác nhận.');
	return client.confirmCapture(item.sessionId, {
		draftVersion: payload.draftVersion,
		idempotencyKey: item.idempotencyKey,
	});
}

async function handleDiagnosisPhoto(
	client: ApiClient,
	initial: DiagnosisPhotoPayload,
	ctx: OutboxHandlerContext,
): Promise<unknown> {
	let payload = initial;
	if (!payload.mediaId) {
		const uploaded = await client.uploadMediaAsset(payload.file, payload.filename, payload.purpose);
		payload = { ...payload, mediaId: uploaded.mediaId };
		await ctx.update({ payload });
	}
	const mediaId = payload.mediaId;
	if (!mediaId) throw new Error('Thiếu mã ảnh đã tải lên.');
	let caseId = payload.caseId;
	if (!caseId) {
		// If the previous create succeeded but the response was lost, reuse that case
		// instead of creating a duplicate business record.
		const cases = await client.listDiagnosisCases();
		const existing = cases.find((entry) => entry.mediaIds?.includes(mediaId));
		if (existing) {
			caseId = existing.caseId;
		} else {
			const created = await client.createDiagnosisCase({ mediaIds: [mediaId] });
			caseId = created.caseId;
		}
		payload = { ...payload, caseId };
		await ctx.update({ payload });
	}
	return { mediaId, caseId };
}

function defaultStore(): OutboxStore {
	return typeof indexedDB !== 'undefined' ? createDexieOutboxStore() : createMemoryOutboxStore();
}

export function createAppOutbox(client: ApiClient, options: AppOutboxOptions = {}): OutboxService {
	const dispatch: OutboxHandler = async (item, ctx) => {
		const payload = item.payload as
			| CaptureTurnPayload
			| VoiceAudioPayload
			| CaptureConfirmPayload
			| DiagnosisPhotoPayload
			| undefined;
		switch (payload?.kind) {
			case 'capture_turn':
				return handleCaptureTurn(client, payload, item, ctx);
			case 'voice_audio':
				return handleVoiceAudio(client, payload, item, ctx);
			case 'capture_confirm':
				return handleCaptureConfirm(client, payload, item);
			case 'diagnosis_photo':
				return handleDiagnosisPhoto(client, payload, ctx);
			default:
				throw new Error('Mục hàng đợi không hợp lệ.');
		}
	};
	return createOutbox({
		store: options.store ?? defaultStore(),
		handlers: {
			voice: dispatch,
			text: dispatch,
			chip: dispatch,
			confirm: dispatch,
			image: dispatch,
		},
		isOnline: options.isOnline,
		autoDrain: options.autoDrain,
	});
}

/** Shared outbox for the PWA; Dexie/IndexedDB in browsers, memory in tests. */
export const appOutbox = createAppOutbox(api);
