import { describe, expect, it, vi } from 'vitest';
import type {
	AdvisoryConversationDetail,
	ApiClient,
	AssistantResponse,
	DiagnosisCaseResponse,
	MediaAssetResponse,
} from '#lib/kernel/api';
import { ApiError } from '#lib/kernel/api/errors';
import {
	createAppOutbox,
	createMemoryOutboxStore,
	type OutboxEvent,
	type OutboxItem,
	type OutboxService,
} from '#lib/offline';
import { createAiCenterController } from '../ai-center-controller.svelte';
import { mergeDiagnosisCasesIntoTurns } from '../assistant-conversation';
import {
	diagnosisTurnFromOutboxItem,
	diagnosisViewFromTurn,
	isAiDiagnosisPhotoPayload,
} from '../diagnosis-in-conversation';

const mediaAsset: MediaAssetResponse = {
	mediaId: 'media-1',
	purpose: 'DIAGNOSIS_PHOTO',
	mime: 'image/png',
	sizeBytes: 24_000,
	checksum: 'a'.repeat(64),
	originalName: 'leaf.png',
	status: 'READY',
	ttlAt: null,
	createdAt: '2026-12-18T03:00:00.000Z',
};

function makeCase(overrides: Partial<DiagnosisCaseResponse> = {}): DiagnosisCaseResponse {
	return {
		caseId: 'case-1',
		status: 'COMPLETED',
		subjectDomain: 'CROP',
		unitId: 'unit-1',
		siteId: 'site-1',
		speciesId: 'CROP_CABBAGE_SWEET',
		originConversationId: 'conv-1',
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
		modelVersion: 'vision-test',
		kbVersion: 'profile-1@2',
		policyVersion: 'confidence.mvp1.1',
		errorCode: null,
		createdAt: '2026-12-18T03:00:00.000Z',
		completedAt: '2026-12-18T03:00:05.000Z',
		...overrides,
	};
}

function fakeClient(overrides: Partial<ApiClient> = {}): ApiClient {
	return {
		sendAssistantMessage: vi.fn(),
		listAdvisoryConversations: vi.fn(),
		getAdvisoryConversation: vi.fn(),
		createAdvisoryConversation: vi.fn().mockResolvedValue({
			id: 'conv-1',
			householdId: 'hh-1',
			context: {},
			status: 'ACTIVE',
			createdAt: '2026-12-18T02:59:00.000Z',
			updatedAt: '2026-12-18T02:59:00.000Z',
		}),
		transcribeAudio: vi.fn(),
		submitAdvisoryFeedback: vi.fn(),
		uploadMediaAsset: vi.fn(),
		createDiagnosisCase: vi.fn(),
		listDiagnosisCases: vi.fn().mockResolvedValue([]),
		getDiagnosisCase: vi.fn(),
		...overrides,
	} as unknown as ApiClient;
}

const photoFile = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'leaf.png', {
	type: 'image/png',
});

const answer: AssistantResponse = {
	kind: 'ANSWER',
	conversationId: 'conv-1',
	messageId: 'msg-2',
	answer: { text: 'Câu trả lời', answerKind: 'FALLBACK', citations: [] },
};

function createFakeOutbox() {
	let items: OutboxItem[] = [];
	const listeners = new Set<(event: OutboxEvent) => void>();
	const outbox = {
		enqueue: vi.fn(async (input: Parameters<OutboxService['enqueue']>[0]) => {
			const item: OutboxItem = {
				id: items.length + 1,
				clientTurnId: input.clientTurnId ?? `client-${items.length + 1}`,
				idempotencyKey: input.idempotencyKey ?? `key-${items.length + 1}`,
				modality: input.modality,
				payload: input.payload,
				status: 'pending',
				attempts: 0,
				createdAt: 1_760_000_000_000 + items.length,
			};
			items = [...items, item];
			return item;
		}),
		subscribe: vi.fn((listener: (event: OutboxEvent) => void) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		}),
		retry: vi.fn(async () => {}),
		discard: vi.fn(async () => {}),
		list: vi.fn(() => items),
	};
	const emit = (event: OutboxEvent): void => {
		for (const listener of listeners) listener(event);
	};
	return {
		outbox: outbox as unknown as OutboxService,
		emit,
		setItems: (next: OutboxItem[]) => (items = next),
	};
}

describe('AI Center in-conversation diagnosis model', () => {
	it('maps a completed case to top candidate, confidence, source and disclaimer', () => {
		const state = {
			phase: 'COMPLETED' as const,
			caseId: 'case-1',
			case: makeCase(),
		};
		const view = diagnosisViewFromTurn(state);
		expect(view?.topLabel).toBe('Sâu tơ');
		expect(view?.topConfidence).toBe(86);
		expect(view?.others.map((item) => item.label)).toEqual(['Đốm vòng']);
		expect(view?.disclaimer).toContain('Kết quả từ AI mang tính tham khảo');
	});

	it('maps retake guidance/flags and provider failure messages', () => {
		const retake = diagnosisViewFromTurn({
			phase: 'NEEDS_RETAKE',
			case: makeCase({
				status: 'NEEDS_RETAKE',
				candidates: [],
				quality: {
					acceptable: false,
					flags: ['TOO_SMALL'],
					retakeGuidance: 'Ảnh quá nhỏ hoặc mờ.',
				},
			}),
		});
		expect(retake?.retake).toMatchObject({
			title: 'Cần chụp lại ảnh',
			guidance: 'Ảnh quá nhỏ hoặc mờ.',
		});

		const failed = diagnosisViewFromTurn({
			phase: 'FAILED',
			case: makeCase({ status: 'FAILED', candidates: [], errorCode: 'AI_PROVIDER_UNAVAILABLE' }),
		});
		expect(failed?.failureMessage).toMatch(/Dịch vụ AI chưa sẵn sàng/);
		expect(failed?.top).toBeUndefined();
	});

	it('merges only cases linked to the conversation ordered by createdAt', () => {
		const turns = [
			{
				id: 'm1',
				role: 'user' as const,
				text: 'Hỏi',
				createdAt: '2026-12-18T02:00:00.000Z',
			},
			{
				id: 'm2',
				role: 'assistant' as const,
				text: 'Đáp',
				createdAt: '2026-12-18T02:00:01.000Z',
			},
		];
		const merged = mergeDiagnosisCasesIntoTurns(
			turns,
			[
				makeCase({ caseId: 'case-a', originConversationId: 'conv-1' }),
				makeCase({ caseId: 'case-b', originConversationId: 'conv-other' }),
				makeCase({
					caseId: 'case-c',
					originConversationId: 'conv-1',
					createdAt: '2026-12-18T01:00:00.000Z',
				}),
			],
			'conv-1',
		);
		expect(merged.map((turn) => turn.id)).toEqual([
			'diagnosis-case-c',
			'm1',
			'm2',
			'diagnosis-case-a',
		]);
		expect(merged[0]?.diagnosis?.phase).toBe('COMPLETED');
	});

	it('recognises only AI Center queued photo payloads and maps failed outbox state', () => {
		expect(
			isAiDiagnosisPhotoPayload({
				kind: 'diagnosis_photo',
				file: photoFile,
				filename: 'leaf.png',
				purpose: 'DIAGNOSIS_PHOTO',
				linkConversation: true,
			}),
		).toBe(true);
		expect(
			isAiDiagnosisPhotoPayload({
				kind: 'diagnosis_photo',
				file: photoFile,
				filename: 'leaf.png',
				purpose: 'DIAGNOSIS_PHOTO',
			}),
		).toBe(false);
		const queued = diagnosisTurnFromOutboxItem({
			id: 7,
			clientTurnId: 'photo-1',
			idempotencyKey: 'key-photo-1',
			modality: 'image',
			payload: {},
			status: 'failed',
			attempts: 2,
			lastError: 'Ảnh không hợp lệ',
			createdAt: 1_760_000_000_000,
		});
		expect(queued).toMatchObject({
			phase: 'QUEUED',
			queued: true,
			outboxId: 7,
			error: 'Ảnh không hợp lệ',
			errorKind: 'request',
		});
	});
});

describe('AI Center controller photo diagnosis', () => {
	it('creates a conversation when missing, uploads, creates the linked case and polls to COMPLETED', async () => {
		const createAdvisoryConversation = vi.fn().mockResolvedValue({
			id: 'conv-1',
			householdId: 'hh-1',
			context: {},
			status: 'ACTIVE',
			createdAt: '2026-12-18T02:59:00.000Z',
			updatedAt: '2026-12-18T02:59:00.000Z',
		});
		const uploadMediaAsset = vi.fn().mockResolvedValue(mediaAsset);
		const analyzing = makeCase({ status: 'ANALYZING', candidates: [], completedAt: null });
		const createDiagnosisCase = vi.fn().mockResolvedValue(analyzing);
		const getDiagnosisCase = vi.fn().mockResolvedValue(makeCase());
		const client = fakeClient({
			createAdvisoryConversation,
			uploadMediaAsset,
			createDiagnosisCase,
			getDiagnosisCase,
		});
		const controller = createAiCenterController(client, { pollIntervalMs: 1 });

		await controller.scanPhoto({
			file: photoFile,
			filename: 'leaf.png',
			unitId: 'unit-1',
			domain: 'LIVESTOCK',
		});

		await vi.waitFor(() =>
			expect(controller.turns.find((turn) => turn.diagnosis)?.diagnosis?.phase).toBe('COMPLETED'),
		);
		expect(createAdvisoryConversation).toHaveBeenCalledTimes(1);
		expect(uploadMediaAsset).toHaveBeenCalledWith(photoFile, 'leaf.png', 'DIAGNOSIS_PHOTO');
		expect(createDiagnosisCase).toHaveBeenCalledWith({
			mediaIds: ['media-1'],
			unitId: 'unit-1',
			domain: 'LIVESTOCK',
			originConversationId: 'conv-1',
			idempotencyKey: expect.stringMatching(/^key-photo-/),
		});
		expect(getDiagnosisCase).toHaveBeenCalledWith('case-1');
		expect(controller.conversationId).toBe('conv-1');
		const diagnosisTurn = controller.turns.find((turn) => turn.diagnosis);
		expect(diagnosisTurn?.diagnosis?.case?.candidates[0]?.label).toBe('Sâu tơ');
		// The turn carries its own photo, shown as the user's bubble above the answer.
		expect(controller.turns).toHaveLength(1);
		expect(diagnosisTurn?.photo).toBe(photoFile);
		controller.dispose();
	});

	it('fails closed on provider FAILED and retries with a new idempotency key reusing the uploaded media', async () => {
		const uploadMediaAsset = vi.fn().mockResolvedValue(mediaAsset);
		const failedCase = makeCase({
			status: 'FAILED',
			candidates: [],
			errorCode: 'AI_PROVIDER_UNAVAILABLE',
			completedAt: '2026-12-18T03:00:01.000Z',
		});
		const createDiagnosisCase = vi.fn().mockResolvedValueOnce(failedCase);
		const getDiagnosisCase = vi.fn().mockResolvedValue(makeCase());
		const client = fakeClient({
			sendAssistantMessage: vi.fn().mockResolvedValue(answer),
			uploadMediaAsset,
			createDiagnosisCase,
			getDiagnosisCase,
		});
		const controller = createAiCenterController(client, { pollIntervalMs: 1 });
		await controller.sendMessage('Xin chào');

		await controller.scanPhoto({ file: photoFile, filename: 'leaf.png' });

		const diagnosisTurn = controller.turns.find((turn) => turn.diagnosis);
		expect(diagnosisTurn?.diagnosis?.phase).toBe('FAILED');
		expect(diagnosisTurn?.diagnosis?.error).toMatch(/Dịch vụ AI chưa sẵn sàng/);
		expect(diagnosisTurn?.diagnosis?.case?.candidates).toEqual([]);
		const firstKey = createDiagnosisCase.mock.calls[0]?.[0]?.idempotencyKey;
		expect(createDiagnosisCase).toHaveBeenCalledWith(
			expect.objectContaining({ originConversationId: 'conv-1', idempotencyKey: firstKey }),
		);

		createDiagnosisCase.mockResolvedValueOnce(
			makeCase({ status: 'ANALYZING', candidates: [], completedAt: null }),
		);
		await controller.retryDiagnosis(diagnosisTurn?.id ?? '');
		await vi.waitFor(() =>
			expect(controller.turns.find((turn) => turn.diagnosis)?.diagnosis?.phase).toBe('COMPLETED'),
		);

		expect(uploadMediaAsset).toHaveBeenCalledTimes(1);
		expect(createDiagnosisCase).toHaveBeenCalledTimes(2);
		const retryCall = createDiagnosisCase.mock.calls[1]?.[0];
		expect(retryCall?.mediaIds).toEqual(['media-1']);
		expect(retryCall?.idempotencyKey).not.toBe(firstKey);
		controller.dispose();
	});

	it('surfaces AI_DAILY_LIMIT on diagnosis creation without enabling retry', async () => {
		const client = fakeClient({
			sendAssistantMessage: vi.fn().mockResolvedValue(answer),
			uploadMediaAsset: vi.fn().mockResolvedValue(mediaAsset),
			createDiagnosisCase: vi
				.fn()
				.mockRejectedValue(
					new ApiError(
						'AI_DAILY_LIMIT',
						'Hôm nay bạn đã dùng trợ lý rất nhiều. Vui lòng thử lại sau.',
						429,
					),
				),
		});
		const controller = createAiCenterController(client);
		await controller.sendMessage('Xin chào');

		await controller.scanPhoto({ file: photoFile, filename: 'leaf.png' });

		const state = controller.turns.find((turn) => turn.diagnosis)?.diagnosis;
		expect(state?.phase).toBe('ERROR');
		expect(state?.errorCode).toBe('AI_DAILY_LIMIT');
		expect(state?.retryable).toBeUndefined();
		expect(state?.error).toContain('Hôm nay bạn đã dùng trợ lý rất nhiều');
		controller.dispose();
	});

	it('queues offline with unit/conversation payload and polls the case when the outbox processes it', async () => {
		let online = true;
		const fake = createFakeOutbox();
		const client = fakeClient({
			sendAssistantMessage: vi.fn().mockResolvedValue(answer),
			getDiagnosisCase: vi.fn().mockResolvedValue(makeCase()),
		});
		const controller = createAiCenterController(client, {
			isOnline: () => online,
			pollIntervalMs: 1,
			loadOutbox: async () => fake.outbox,
		});
		await controller.sendMessage('Xin chào');
		await vi.waitFor(() => expect(vi.mocked(fake.outbox.subscribe)).toHaveBeenCalled());

		online = false;
		await controller.scanPhoto({ file: photoFile, filename: 'leaf.png', unitId: 'unit-1' });

		const enqueued = vi.mocked(fake.outbox.enqueue).mock.calls[0]?.[0];
		expect(enqueued).toMatchObject({
			modality: 'image',
			payload: {
				kind: 'diagnosis_photo',
				filename: 'leaf.png',
				purpose: 'DIAGNOSIS_PHOTO',
				unitId: 'unit-1',
				originConversationId: 'conv-1',
				linkConversation: true,
			},
		});
		expect(enqueued?.idempotencyKey).toMatch(/^key-photo-/);
		const queuedTurn = controller.turns.find((turn) => turn.diagnosis);
		expect(queuedTurn?.diagnosis?.phase).toBe('QUEUED');

		online = true;
		const item: OutboxItem = {
			id: 1,
			clientTurnId: enqueued?.clientTurnId ?? '',
			idempotencyKey: enqueued?.idempotencyKey ?? '',
			modality: 'image',
			payload: { ...(enqueued?.payload as Record<string, unknown>), caseId: 'case-1' },
			status: 'pending',
			attempts: 1,
			createdAt: 1_760_000_000_000,
		};
		fake.emit({
			type: 'processed',
			item,
			result: { mediaId: 'media-1', caseId: 'case-1' },
		});

		await vi.waitFor(() =>
			expect(controller.turns.find((turn) => turn.diagnosis)?.diagnosis?.phase).toBe('COMPLETED'),
		);
		expect(client.getDiagnosisCase).toHaveBeenCalledWith('case-1');
		controller.dispose();
	});

	it('queues two offline photos in the real app outbox without duplicating turns and resolves both on drain', async () => {
		let online = true;
		let caseSeq = 0;
		const createDiagnosisCase = vi.fn(
			async (request: { mediaIds: string[]; originConversationId?: string }) => {
				caseSeq += 1;
				return makeCase({
					caseId: `case-${caseSeq}`,
					status: 'ANALYZING',
					mediaIds: request.mediaIds,
					originConversationId: request.originConversationId ?? null,
					candidates: [],
					completedAt: null,
				});
			},
		);
		const uploadMediaAsset = vi
			.fn()
			.mockImplementationOnce(async () => ({ ...mediaAsset, mediaId: 'media-1' }))
			.mockImplementationOnce(async () => ({ ...mediaAsset, mediaId: 'media-2' }));
		const getDiagnosisCase = vi.fn(async (caseId: string) =>
			makeCase({
				caseId,
				status: 'COMPLETED',
				mediaIds: ['media-1'],
				originConversationId: 'conv-1',
			}),
		);
		const client = fakeClient({
			sendAssistantMessage: vi.fn().mockResolvedValue(answer),
			uploadMediaAsset,
			createDiagnosisCase,
			getDiagnosisCase,
		});
		const outbox = createAppOutbox(client, {
			store: createMemoryOutboxStore(),
			isOnline: () => online,
			autoDrain: false,
		});
		const subscribe = vi.spyOn(outbox, 'subscribe');
		const controller = createAiCenterController(client, {
			isOnline: () => online,
			pollIntervalMs: 1,
			loadOutbox: async () => outbox,
		});
		await vi.waitFor(() => expect(subscribe).toHaveBeenCalled());

		await controller.sendMessage('Xin chào');
		online = false;
		await controller.scanPhoto({ file: photoFile, filename: 'leaf-1.png' });
		await controller.scanPhoto({ file: photoFile, filename: 'leaf-2.png' });

		expect(outbox.list()).toHaveLength(2);
		let diagnosisTurns = controller.turns.filter((turn) => turn.diagnosis);
		expect(diagnosisTurns).toHaveLength(2);
		expect(new Set(diagnosisTurns.map((turn) => turn.diagnosis?.outboxKey)).size).toBe(2);
		expect(diagnosisTurns.every((turn) => turn.diagnosis?.phase === 'QUEUED')).toBe(true);

		online = true;
		await outbox.drain();

		await vi.waitFor(() => {
			diagnosisTurns = controller.turns.filter((turn) => turn.diagnosis);
			expect(diagnosisTurns).toHaveLength(2);
			expect(diagnosisTurns.every((turn) => turn.diagnosis?.phase === 'COMPLETED')).toBe(true);
		});
		expect(controller.turns).toHaveLength(4);
		expect(controller.turns.some((turn) => turn.id.startsWith('diagnosis-outbox-'))).toBe(false);
		outbox.dispose();
		controller.dispose();
	});

	it('restores a queued diagnosis after reload from the same outbox and shows the result on drain', async () => {
		let online = true;
		const createDiagnosisCase = vi.fn(async (request: { mediaIds: string[] }) =>
			makeCase({
				caseId: 'case-reload',
				status: 'ANALYZING',
				mediaIds: request.mediaIds,
				originConversationId: 'conv-1',
				candidates: [],
				completedAt: null,
			}),
		);
		const getDiagnosisCase = vi.fn(async (caseId: string) =>
			makeCase({
				caseId,
				status: 'COMPLETED',
				mediaIds: ['media-1'],
				originConversationId: 'conv-1',
			}),
		);
		const client = fakeClient({
			sendAssistantMessage: vi.fn().mockResolvedValue(answer),
			uploadMediaAsset: vi.fn().mockResolvedValue(mediaAsset),
			createDiagnosisCase,
			getDiagnosisCase,
		});
		const outbox = createAppOutbox(client, {
			store: createMemoryOutboxStore(),
			isOnline: () => online,
			autoDrain: false,
		});
		const subscribe = vi.spyOn(outbox, 'subscribe');
		const controllerA = createAiCenterController(client, {
			isOnline: () => online,
			pollIntervalMs: 1,
			loadOutbox: async () => outbox,
		});
		await vi.waitFor(() => expect(subscribe).toHaveBeenCalledTimes(1));

		await controllerA.sendMessage('Hội thoại trước khi reload');
		expect(controllerA.conversationId).toBe('conv-1');
		online = false;
		await controllerA.scanPhoto({ file: photoFile, filename: 'pending.png' });
		expect(outbox.list()).toHaveLength(1);
		controllerA.dispose();

		const controllerB = createAiCenterController(client, {
			isOnline: () => online,
			pollIntervalMs: 1,
			loadOutbox: async () => outbox,
		});
		await vi.waitFor(() => expect(subscribe).toHaveBeenCalledTimes(2));
		await vi.waitFor(() => expect(controllerB.conversationId).toBe('conv-1'));
		let diagnosisTurns = controllerB.turns.filter((turn) => turn.diagnosis);
		expect(diagnosisTurns).toHaveLength(1);
		expect(diagnosisTurns[0]?.diagnosis?.phase).toBe('QUEUED');
		expect(diagnosisTurns[0]?.diagnosis?.outboxKey).toMatch(/^key-photo-/);

		online = true;
		await outbox.drain();
		await vi.waitFor(() =>
			expect(controllerB.turns.find((turn) => turn.diagnosis)?.diagnosis?.phase).toBe('COMPLETED'),
		);
		diagnosisTurns = controllerB.turns.filter((turn) => turn.diagnosis);
		expect(diagnosisTurns).toHaveLength(1);
		expect(controllerB.conversationId).toBe('conv-1');
		expect(createDiagnosisCase).toHaveBeenCalledWith(
			expect.objectContaining({ originConversationId: 'conv-1' }),
		);
		controllerB.dispose();
		outbox.dispose();
	});

	it('ignores old queued conversation after startNewConversation when retrying the real app outbox', async () => {
		let online = true;
		let conversationSeq = 0;
		const sendAssistantMessage = vi.fn(async () => ({
			...answer,
			conversationId: `conv-${++conversationSeq}`,
		}));
		let caseSeq = 0;
		const createDiagnosisCase = vi.fn(
			async (request: { mediaIds: string[]; originConversationId?: string }) => {
				caseSeq += 1;
				return makeCase({
					caseId: `case-${caseSeq}`,
					status: 'ANALYZING',
					mediaIds: request.mediaIds,
					originConversationId: request.originConversationId ?? null,
					candidates: [],
					completedAt: null,
				});
			},
		);
		const client = fakeClient({
			sendAssistantMessage,
			uploadMediaAsset: vi.fn().mockResolvedValue(mediaAsset),
			createDiagnosisCase,
			getDiagnosisCase: vi.fn().mockResolvedValue(makeCase()),
		});
		const outbox = createAppOutbox(client, {
			store: createMemoryOutboxStore(),
			isOnline: () => online,
			autoDrain: false,
		});
		const subscribe = vi.spyOn(outbox, 'subscribe');
		const controller = createAiCenterController(client, {
			isOnline: () => online,
			pollIntervalMs: 1,
			loadOutbox: async () => outbox,
		});
		await vi.waitFor(() => expect(subscribe).toHaveBeenCalled());

		await controller.sendMessage('Hội thoại cũ');
		expect(controller.conversationId).toBe('conv-1');
		online = false;
		await controller.scanPhoto({ file: photoFile, filename: 'old-1.png' });
		await controller.scanPhoto({ file: photoFile, filename: 'old-2.png' });
		const queued = outbox.list();
		expect(queued).toHaveLength(2);
		const [firstItem, secondItem] = queued;
		expect(firstItem?.id).toBeTypeOf('number');
		expect(secondItem?.id).toBeTypeOf('number');

		controller.startNewConversation();
		expect(controller.conversationId).toBeNull();
		expect(controller.turns).toHaveLength(0);

		online = true;
		await outbox.retry(firstItem?.id ?? 0);
		expect(controller.conversationId).toBeNull();
		expect(controller.turns).toHaveLength(0);

		await controller.sendMessage('Hội thoại mới');
		expect(controller.conversationId).toBe('conv-2');
		expect(controller.turns).toHaveLength(2);

		await outbox.retry(secondItem?.id ?? 0);
		expect(controller.conversationId).toBe('conv-2');
		expect(controller.turns).toHaveLength(2);
		expect(controller.turns.every((turn) => !turn.diagnosis)).toBe(true);
		expect(createDiagnosisCase).toHaveBeenCalledTimes(2);
		expect(createDiagnosisCase).toHaveBeenCalledWith(
			expect.objectContaining({ originConversationId: 'conv-1' }),
		);
		outbox.dispose();
		controller.dispose();
	});

	it('queues a second photo submitted while scanning instead of dropping it', async () => {
		const uploadGate = Promise.withResolvers<void>();
		const uploadMediaAsset = vi
			.fn()
			.mockImplementationOnce(async () => {
				await uploadGate.promise;
				return { ...mediaAsset, mediaId: 'media-1' };
			})
			.mockImplementationOnce(async () => ({ ...mediaAsset, mediaId: 'media-2' }));
		const createDiagnosisCase = vi.fn().mockResolvedValue(makeCase({ status: 'COMPLETED' }));
		const client = fakeClient({
			createAdvisoryConversation: vi.fn().mockResolvedValue({
				id: 'conv-1',
				householdId: 'hh-1',
				context: {},
				status: 'ACTIVE',
				createdAt: '2026-12-18T02:59:00.000Z',
				updatedAt: '2026-12-18T02:59:00.000Z',
			}),
			uploadMediaAsset,
			createDiagnosisCase,
			getDiagnosisCase: vi.fn().mockResolvedValue(makeCase()),
		});
		const controller = createAiCenterController(client, { pollIntervalMs: 1 });

		const first = controller.scanPhoto({ file: photoFile, filename: 'first.png' });
		expect(controller.scanningPhoto).toBe(true);
		const second = controller.scanPhoto({ file: photoFile, filename: 'second.png' });
		await Promise.resolve();
		expect(controller.turns).toHaveLength(1);

		uploadGate.resolve();
		await Promise.all([first, second]);

		expect(controller.scanningPhoto).toBe(false);
		expect(controller.turns).toHaveLength(2);
		expect(controller.turns.filter((turn) => turn.diagnosis)).toHaveLength(2);
		expect(uploadMediaAsset).toHaveBeenCalledTimes(2);
		expect(createDiagnosisCase).toHaveBeenCalledTimes(2);
		controller.dispose();
	});

	it('classifies a non-network poll error as request and retries polling the same case', async () => {
		const getDiagnosisCase = vi
			.fn()
			.mockRejectedValueOnce(new ApiError('HTTP_500', 'Máy chủ lỗi', 500))
			.mockResolvedValue(makeCase({ status: 'COMPLETED' }));
		const createDiagnosisCase = vi
			.fn()
			.mockResolvedValue(makeCase({ status: 'ANALYZING', candidates: [], completedAt: null }));
		const client = fakeClient({
			sendAssistantMessage: vi.fn().mockResolvedValue(answer),
			uploadMediaAsset: vi.fn().mockResolvedValue(mediaAsset),
			createDiagnosisCase,
			getDiagnosisCase,
		});
		const controller = createAiCenterController(client, { pollIntervalMs: 1 });
		await controller.sendMessage('Xin chào');

		await controller.scanPhoto({ file: photoFile, filename: 'leaf.png' });
		const diagnosisTurn = controller.turns.find((turn) => turn.diagnosis);
		await vi.waitFor(() =>
			expect(controller.turns.find((turn) => turn.diagnosis)?.diagnosis?.phase).toBe('ERROR'),
		);
		expect(diagnosisTurn?.diagnosis?.errorKind).toBe('request');
		expect(diagnosisTurn?.diagnosis?.caseId).toBe('case-1');
		expect(getDiagnosisCase).toHaveBeenCalledTimes(1);

		await controller.retryDiagnosis(diagnosisTurn?.id ?? '');
		await vi.waitFor(() =>
			expect(controller.turns.find((turn) => turn.diagnosis)?.diagnosis?.phase).toBe('COMPLETED'),
		);
		expect(createDiagnosisCase).toHaveBeenCalledTimes(1);
		expect(getDiagnosisCase).toHaveBeenCalledTimes(2);
		controller.dispose();
	});

	it('restores persisted diagnosis cases when reopening history for the same conversation', async () => {
		const detail: AdvisoryConversationDetail = {
			conversation: {
				id: 'conv-old',
				householdId: 'hh-1',
				context: {},
				status: 'ACTIVE',
				createdAt: '2026-12-18T01:00:00.000Z',
				updatedAt: '2026-12-18T02:00:00.000Z',
			},
			messages: [
				{
					id: 'u1',
					conversationId: 'conv-old',
					role: 'USER',
					content: 'Hỏi về sâu tơ',
					modality: 'TEXT',
					citations: [],
					createdAt: '2026-12-18T01:00:01.000Z',
				},
				{
					id: 'a1',
					conversationId: 'conv-old',
					role: 'ASSISTANT',
					content: 'Trả lời',
					modality: 'TEXT',
					citations: [],
					createdAt: '2026-12-18T01:00:02.000Z',
				},
			],
		};
		const client = fakeClient({
			getAdvisoryConversation: vi.fn().mockResolvedValue(detail),
			listDiagnosisCases: vi.fn().mockResolvedValue([
				makeCase({
					caseId: 'case-old',
					originConversationId: 'conv-old',
					createdAt: '2026-12-18T01:05:00.000Z',
				}),
				makeCase({
					caseId: 'case-other',
					originConversationId: 'conv-other',
					createdAt: '2026-12-18T01:06:00.000Z',
				}),
			]),
		});
		const controller = createAiCenterController(client);

		const opened = await controller.openConversation('conv-old');

		expect(opened).toBe(true);
		expect(controller.turns.some((turn) => turn.id === 'diagnosis-case-old')).toBe(true);
		expect(controller.turns.some((turn) => turn.id === 'diagnosis-case-other')).toBe(false);
		const diagnosisTurn = controller.turns.find((turn) => turn.id === 'diagnosis-case-old');
		expect(diagnosisTurn?.diagnosis?.phase).toBe('COMPLETED');
		expect(diagnosisTurn?.diagnosis?.case?.candidates[0]?.label).toBe('Sâu tơ');
		controller.dispose();
	});
});
