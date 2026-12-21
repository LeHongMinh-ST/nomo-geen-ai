import { authState, revalidateSession } from '#lib/features/auth';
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
import type { OutboxItem, OutboxScope } from './outbox-model';
import type {
	CaptureConfirmPayload,
	CaptureTurnPayload,
	CareTaskPayload,
	DiagnosisPhotoPayload,
	VoiceAudioPayload,
} from './outbox-payloads';
import { registerOutboxSessionHooks } from './outbox-session';

export interface AppOutboxOptions {
	store?: OutboxStore;
	isOnline?: () => boolean;
	autoDrain?: boolean;
	getScope?: () => OutboxScope | null;
	beforeDrain?: () => Promise<void> | void;
	retryDelayMs?: number;
	maxRetryDelayMs?: number;
}

async function ensureCaptureSession(
	client: ApiClient,
	item: OutboxItem,
	context: CaptureTurnPayload['context'],
	ctx: OutboxHandlerContext,
): Promise<string> {
	if (item.sessionId) return item.sessionId;
	const created = await client.createCaptureSession(context ?? { screen: 'voice' });
	// All offline turns queued before the first server session share clientSessionId.
	await ctx.assignSession(created.sessionId);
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

async function handleCareTask(
	client: ApiClient,
	payload: CareTaskPayload,
	item: OutboxItem,
): Promise<unknown> {
	switch (payload.action) {
		case 'complete':
			return client.completeCareTask(payload.taskId, {
				idempotencyKey: item.idempotencyKey,
			});
		case 'skip': {
			const reason = payload.reason?.trim();
			return client.skipCareTask(payload.taskId, {
				...(reason ? { reason } : {}),
				idempotencyKey: item.idempotencyKey,
			});
		}
		case 'reschedule': {
			if (!payload.dueDate) throw new Error('Thiếu ngày mới để dời lịch.');
			return client.rescheduleCareTask(payload.taskId, {
				dueDate: payload.dueDate,
				dueTime: payload.dueTime ?? null,
				expectedVersion: payload.expectedVersion ?? 1,
				idempotencyKey: item.idempotencyKey,
			});
		}
		default:
			throw new Error('Thao tác chăm sóc không hợp lệ.');
	}
}

async function handleDiagnosisPhoto(
	client: ApiClient,
	initial: DiagnosisPhotoPayload,
	item: OutboxItem,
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
		let originConversationId = payload.originConversationId;
		if (!originConversationId && payload.linkConversation) {
			const conversation = await client.createAdvisoryConversation();
			originConversationId = conversation.id;
			payload = { ...payload, originConversationId };
			await ctx.update({ payload });
		}
		// Stable idempotencyKey from the outbox item makes retries return the same case
		// even when the create succeeded and the response was lost.
		const created = await client.createDiagnosisCase({
			mediaIds: [mediaId],
			...(payload.unitId ? { unitId: payload.unitId } : {}),
			...(payload.speciesId ? { speciesId: payload.speciesId } : {}),
			...(payload.domain ? { domain: payload.domain } : {}),
			...(originConversationId ? { originConversationId } : {}),
			idempotencyKey: item.idempotencyKey,
		});
		caseId = created.caseId;
		payload = { ...payload, caseId };
		await ctx.update({ payload });
	}
	return { mediaId, caseId };
}

function defaultStore(): OutboxStore {
	return typeof indexedDB !== 'undefined' ? createDexieOutboxStore() : createMemoryOutboxStore();
}

function currentAuthScope(): OutboxScope | null {
	const session = authState.session;
	if (!session) return null;
	return {
		householdId: session.household.householdId,
		accountId: session.account.accountId,
	};
}

export function createAppOutbox(client: ApiClient, options: AppOutboxOptions = {}): OutboxService {
	const dispatch: OutboxHandler = async (item, ctx) => {
		const payload = item.payload as
			| CaptureTurnPayload
			| VoiceAudioPayload
			| CaptureConfirmPayload
			| DiagnosisPhotoPayload
			| CareTaskPayload
			| undefined;
		switch (payload?.kind) {
			case 'capture_turn':
				return handleCaptureTurn(client, payload, item, ctx);
			case 'voice_audio':
				return handleVoiceAudio(client, payload, item, ctx);
			case 'capture_confirm':
				return handleCaptureConfirm(client, payload, item);
			case 'diagnosis_photo':
				return handleDiagnosisPhoto(client, payload, item, ctx);
			case 'care_task':
				return handleCareTask(client, payload, item);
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
			care: dispatch,
		},
		isOnline: options.isOnline,
		autoDrain: options.autoDrain,
		getScope: options.getScope,
		beforeDrain: options.beforeDrain,
		retryDelayMs: options.retryDelayMs,
		maxRetryDelayMs: options.maxRetryDelayMs,
	});
}

/** Shared outbox for the PWA; Dexie/IndexedDB in browsers, memory in tests. */
export const appOutbox = createAppOutbox(api, {
	getScope: currentAuthScope,
	beforeDrain: revalidateSession,
});

registerOutboxSessionHooks({
	clear: () => appOutbox.clear(),
	resume: () => {
		if (currentAuthScope()) void appOutbox.drain();
	},
});
