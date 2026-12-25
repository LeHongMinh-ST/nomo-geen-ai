import { describe, expect, it, vi } from 'vitest';
import type { AdvisoryConversationDetail, ApiClient, AssistantResponse } from '#lib/kernel/api';
import { createAiCenterController } from '../ai-center-controller.svelte';
import {
	blockedDescription,
	blockedReasonLabel,
	historyItemFromConversation,
	turnFromAssistantResponse,
	turnsFromConversation,
} from '../assistant-conversation';

function fakeClient(overrides: Partial<ApiClient> = {}): ApiClient {
	return {
		sendAssistantMessage: vi.fn(),
		createAdvisoryConversation: vi.fn().mockResolvedValue({
			id: 'conv-1',
			householdId: 'hh-1',
			context: {},
			status: 'ACTIVE',
			createdAt: '2026-12-18T02:59:00.000Z',
			updatedAt: '2026-12-18T02:59:00.000Z',
		}),
		listAdvisoryConversations: vi.fn(),
		getAdvisoryConversation: vi.fn(),
		transcribeAudio: vi.fn(),
		submitAdvisoryFeedback: vi.fn(),
		...overrides,
	} as unknown as ApiClient;
}

const groundedAnswer: AssistantResponse = {
	kind: 'ANSWER',
	conversationId: 'conv-1',
	messageId: 'msg-2',
	answerId: 'ans-1',
	answer: {
		text: 'Theo tri thức đã duyệt về sâu tơ.\n• Bắt sâu thủ công\n• Luân canh cây khác họ',
		answerKind: 'GROUNDED',
		citations: [
			{
				title: 'Phòng trừ sâu tơ trên cải ngọt',
				chunkId: 'chunk-1',
				version: 1,
				knowledgeItemId: 'kb-1',
			},
		],
	},
};

describe('AI Center controller', () => {
	it('shows the answer while it is being written, then completes the same card', async () => {
		const finished = Promise.withResolvers<AssistantResponse>();
		const send = vi.fn((_body: unknown, onPartial?: (text: string) => void) => {
			onPartial?.('Bắt sâu bằng tay.');
			return finished.promise;
		});
		const controller = createAiCenterController(fakeClient({ sendAssistantMessage: send }));
		const reply = controller.sendMessage('Sâu tơ xử lý thế nào?');

		await vi.waitFor(() => {
			expect(controller.turns.at(-1)?.partial).toBe(true);
		});
		const partial = controller.turns.at(-1);
		expect(partial).toMatchObject({
			partial: true,
			kind: 'ANSWER',
			answer: { conclusion: 'Bắt sâu bằng tay.' },
		});
		expect(controller.sending).toBe(true);

		finished.resolve(groundedAnswer);
		const turn = await reply;
		expect(controller.turns).toHaveLength(2);
		expect(turn?.id).toBe(partial?.id);
		expect(turn?.partial).toBeUndefined();
		expect(turn?.answerId).toBe('ans-1');
	});

	it('drops a half-written answer when the connection breaks', async () => {
		const send = vi.fn(async (_body: unknown, onPartial?: (text: string) => void) => {
			onPartial?.('Bắt sâu bằng tay.');
			throw new TypeError('network');
		});
		const controller = createAiCenterController(fakeClient({ sendAssistantMessage: send }));
		expect(await controller.sendMessage('Sâu tơ xử lý thế nào?')).toBeNull();
		expect(controller.turns).toEqual([]);
		expect(controller.error).not.toBe('');
	});

	it('maps ANSWER with sources, disclaimer and keeps conversationId across turns', async () => {
		const send = vi
			.fn()
			.mockResolvedValueOnce(groundedAnswer)
			.mockResolvedValueOnce({ ...groundedAnswer, messageId: 'msg-4' });
		const controller = createAiCenterController(
			fakeClient({ sendAssistantMessage: send as ApiClient['sendAssistantMessage'] }),
		);

		const turn = await controller.sendMessage('Sâu tơ trên cải ngọt xử lý thế nào?', 'VOICE');

		expect(turn?.kind).toBe('ANSWER');
		expect(turn?.answer?.answerKind).toBe('GROUNDED');
		expect(turn?.answer?.conclusion).toContain('sâu tơ');
		expect(turn?.answer?.details).toEqual(['Bắt sâu thủ công', 'Luân canh cây khác họ']);
		expect(turn?.answer?.sources).toEqual([
			{
				title: 'Phòng trừ sâu tơ trên cải ngọt',
				subtitle: 'Phiên bản 1',
				chunkId: 'chunk-1',
				version: 1,
				knowledgeItemId: 'kb-1',
			},
		]);
		expect(turn?.answer?.disclaimer).toMatch(/nguồn đã kiểm duyệt/);
		expect(controller.conversationId).toBe('conv-1');
		expect(controller.turns.map((item) => item.role)).toEqual(['user', 'assistant']);

		const firstBody = send.mock.calls[0]?.[0];
		expect(firstBody).toMatchObject({
			text: 'Sâu tơ trên cải ngọt xử lý thế nào?',
			modality: 'VOICE',
			screenContext: { screen: 'ai' },
			conversationId: 'conv-1',
		});
		expect(typeof firstBody?.clientMessageId).toBe('string');

		await controller.sendMessage('Hỏi tiếp', 'TEXT');
		const secondBody = send.mock.calls[1]?.[0];
		expect(secondBody).toMatchObject({
			text: 'Hỏi tiếp',
			conversationId: 'conv-1',
			screenContext: { screen: 'ai' },
		});
		expect(typeof secondBody?.clientMessageId).toBe('string');
	});

	it('keeps readAnswer, answer and understanding in one turn and old history without it', () => {
		const response: AssistantResponse & { kind: 'CLARIFY' } = {
			kind: 'CLARIFY',
			conversationId: 'conv-1',
			messageId: 'msg-mix',
			answer: { text: 'Mình đã ghi nhận.', answerKind: 'GROUNDED', citations: [] },
			readAnswer: {
				text: 'Ngày mai bạn có một việc.',
				answerKind: 'GROUNDED',
				citations: [],
			},
			clarification: { question: 'Bạn xác nhận lưu chứ?', options: [] },
			understanding: {
				heard: 'tưới cải ngon',
				understood: 'tưới cải ngọt',
				corrections: [{ from: 'cải ngon', to: 'cải ngọt' }],
				unit: { label: 'Cải ngọt - Luống 1', source: 'CONTEXT' },
			},
		};
		const turn = turnFromAssistantResponse(response, 'tưới cải ngon');
		expect(turn.readAnswer?.conclusion).toContain('Ngày mai');
		expect(turn.answer?.conclusion).toContain('ghi nhận');
		expect(turn.clarification?.question).toContain('xác nhận');
		expect(turn.understanding).toEqual(response.understanding);

		const history = turnsFromConversation({
			messages: [
				{
					id: 'u-1',
					role: 'USER',
					content: 'tưới cải ngon',
					modality: 'VOICE',
					createdAt: '2026-12-23T09:00:00.000Z',
				},
				{
					id: 'a-1',
					role: 'ASSISTANT',
					content: 'Mình hiểu.',
					metadata: { assistantResponse: response },
					createdAt: '2026-12-23T09:00:01.000Z',
				},
				{
					id: 'u-old',
					role: 'USER',
					content: 'Hôm nay tưới rau muống',
					modality: 'TEXT',
					createdAt: '2026-12-22T09:00:00.000Z',
				},
				{
					id: 'a-old',
					role: 'ASSISTANT',
					content: 'Đã hiểu.',
					metadata: {
						assistantResponse: {
							kind: 'ANSWER',
							answer: { text: 'Đã hiểu.', answerKind: 'GROUNDED', citations: [] },
						},
					},
					createdAt: '2026-12-22T09:00:01.000Z',
				},
			],
		} as never);
		expect(history[0]?.understanding).toEqual(response.understanding);
		expect(history[1]?.readAnswer?.conclusion).toContain('Ngày mai');
		expect(history[2]?.understanding).toBeUndefined();
		expect(history[3]?.understanding).toBeUndefined();
	});

	it('uses the web disclaimer for fresh and reopened web answers', () => {
		const webCitation = {
			title: 'Tin nông nghiệp',
			url: 'https://example.com/nong-nghiep',
			source: 'web',
		};
		const response: AssistantResponse = {
			kind: 'ANSWER',
			conversationId: 'conv-web',
			messageId: 'msg-web',
			answer: {
				text: 'Giá cà phê hôm nay tăng nhẹ.',
				answerKind: 'GROUNDED',
				citations: [webCitation],
			},
		};
		const fresh = turnFromAssistantResponse(response, 'Giá cà phê hôm nay?');
		expect(fresh.answer?.disclaimer).toMatch(/chưa được NomoGreen kiểm duyệt/);

		const history = turnsFromConversation({
			messages: [
				{
					id: 'a-web',
					role: 'ASSISTANT',
					content: 'Giá cà phê hôm nay tăng nhẹ.',
					citations: [webCitation],
					metadata: { answerKind: 'GROUNDED', assistantResponse: response },
					createdAt: '2026-12-24T10:00:00.000Z',
				},
			],
		} as never);
		expect(history[0]?.answer?.disclaimer).toMatch(/chưa được NomoGreen kiểm duyệt/);
	});

	it('maps CLARIFY options and forwards captureSessionId when an option is chosen', async () => {
		const send = vi
			.fn()
			.mockResolvedValueOnce({
				kind: 'CLARIFY',
				conversationId: 'conv-1',
				messageId: 'msg-2',
				captureSessionId: 'cap-1',
				draftVersion: 1,
				clarification: {
					question: 'Bạn muốn trồng loại cây nào?',
					options: [
						{ value: 'species:cabbage', label: 'Cải ngọt' },
						{ value: 'species:tomato', label: 'Cà chua' },
					],
				},
			} satisfies AssistantResponse)
			.mockResolvedValueOnce({
				kind: 'PROPOSAL',
				conversationId: 'conv-1',
				messageId: 'msg-4',
				captureSessionId: 'cap-1',
				draftVersion: 2,
				answer: {
					text: 'Đã tạo đề xuất để bạn xem lại và xác nhận.',
					answerKind: 'ESCALATE',
					citations: [],
				},
			} satisfies AssistantResponse);
		const controller = createAiCenterController(
			fakeClient({ sendAssistantMessage: send as ApiClient['sendAssistantMessage'] }),
		);

		const clarify = await controller.sendMessage('Hôm nay tôi vừa trồng 1 luống rau cải');
		expect(clarify?.kind).toBe('CLARIFY');
		expect(clarify?.clarification?.question).toBe('Bạn muốn trồng loại cây nào?');
		expect(clarify?.clarification?.options).toHaveLength(2);

		const proposal = await controller.chooseClarification({
			value: 'species:cabbage',
			label: 'Cải ngọt',
		});
		expect(proposal?.kind).toBe('PROPOSAL');
		expect(proposal?.captureSessionId).toBe('cap-1');
		expect(proposal?.draftVersion).toBe(2);
		const choiceBody = send.mock.calls[1]?.[0];
		expect(choiceBody).toMatchObject({
			text: 'Cải ngọt',
			modality: 'CHIP',
			conversationId: 'conv-1',
			captureSessionId: 'cap-1',
			choice: { value: 'species:cabbage', label: 'Cải ngọt' },
		});
		expect(typeof choiceBody?.clientMessageId).toBe('string');
	});

	it('forwards a Để sau clarify choice as the existing defer text path', async () => {
		const send = vi.fn().mockResolvedValue({
			kind: 'PROPOSAL',
			conversationId: 'conv-1',
			messageId: 'msg-4',
			captureSessionId: 'cap-1',
			draftVersion: 2,
			answer: { text: 'Đã tạo đề xuất.', answerKind: 'ESCALATE', citations: [] },
		} satisfies AssistantResponse);
		const controller = createAiCenterController(
			fakeClient({ sendAssistantMessage: send as ApiClient['sendAssistantMessage'] }),
		);
		const turn = await controller.chooseClarification({ value: 'defer', label: 'Để sau' });
		expect(turn?.kind).toBe('PROPOSAL');
		expect(send.mock.calls[0]?.[0]).toMatchObject({
			text: 'Để sau',
			modality: 'CHIP',
			choice: { value: 'defer', label: 'Để sau' },
		});
	});

	it('maps BLOCKED with a clear reason and never fabricates sources', async () => {
		const send = vi.fn().mockResolvedValue({
			kind: 'BLOCKED',
			conversationId: 'conv-9',
			messageId: 'msg-9',
			blockedReason: 'PRESCRIPTION_NOT_ALLOWED',
			answer: {
				text: 'Mình không kê liều hay hướng dẫn dùng thuốc/hóa chất ngoài danh mục đã duyệt.',
				answerKind: 'REFUSED',
				citations: [],
			},
		} satisfies AssistantResponse);
		const controller = createAiCenterController(
			fakeClient({ sendAssistantMessage: send as ApiClient['sendAssistantMessage'] }),
		);

		const turn = await controller.sendMessage('Phun thuốc cho cải ngọt liều bao nhiêu?');
		if (!turn) throw new Error('Expected BLOCKED turn');
		expect(turn.kind).toBe('BLOCKED');
		expect(turn?.blockedReason).toBe('PRESCRIPTION_NOT_ALLOWED');
		expect(blockedDescription(turn)).toContain('không kê liều');
		expect(blockedReasonLabel(turn?.blockedReason)).toMatch(/Không hỗ trợ kê liều/);
		expect(turn?.answer?.sources).toBeUndefined();
	});

	it('không có câu tiếng Việt cho mã lý do thì không hiện gì thay vì hiện mã', () => {
		expect(blockedReasonLabel('UNSUPPORTED')).toBeUndefined();
	});

	it('maps BLOCKED without answer text to a friendly message instead of the raw code', () => {
		const known = turnFromAssistantResponse({
			kind: 'BLOCKED',
			conversationId: 'conv-x',
			messageId: 'msg-x',
			blockedReason: 'PRESCRIPTION_NOT_ALLOWED',
		});
		expect(known.text).not.toContain('PRESCRIPTION_NOT_ALLOWED');
		expect(known.text).toMatch(/Không hỗ trợ kê liều/);
		expect(blockedDescription(known)).toMatch(/Không hỗ trợ kê liều/);

		const unknown = turnFromAssistantResponse({
			kind: 'BLOCKED',
			conversationId: 'conv-x',
			messageId: 'msg-y',
			blockedReason: 'NEW_UNMAPPED_CODE',
		});
		expect(unknown.text).not.toContain('NEW_UNMAPPED_CODE');
		expect(blockedDescription(unknown)).toBe(
			'Yêu cầu này chưa được hỗ trợ nên trợ lý không trả lời và chưa lưu gì.',
		);
		expect(
			blockedDescription({
				id: 'stored',
				role: 'assistant',
				kind: 'BLOCKED',
				text: 'NEW_UNMAPPED_CODE',
				blockedReason: 'NEW_UNMAPPED_CODE',
			}),
		).toBe('Yêu cầu này chưa được hỗ trợ nên trợ lý không trả lời và chưa lưu gì.');
	});

	it('keeps the text fallback usable after an API error and retries with the same clientMessageId', async () => {
		const send = vi
			.fn()
			.mockResolvedValueOnce({
				kind: 'ANSWER',
				conversationId: 'conv-1',
				messageId: 'msg-2',
				answer: { text: 'Câu trả lời đầu', answerKind: 'FALLBACK', citations: [] },
			} satisfies AssistantResponse)
			.mockRejectedValueOnce(new TypeError('Failed to fetch'))
			.mockResolvedValueOnce({
				kind: 'ANSWER',
				conversationId: 'conv-1',
				messageId: 'msg-4',
				answer: { text: 'Câu trả lời sau khi thử lại', answerKind: 'FALLBACK', citations: [] },
			} satisfies AssistantResponse);
		const controller = createAiCenterController(
			fakeClient({ sendAssistantMessage: send as ApiClient['sendAssistantMessage'] }),
		);

		await controller.sendMessage('Câu hỏi 1');
		expect(controller.turns).toHaveLength(2);

		await controller.sendMessage('Câu hỏi 2');
		expect(controller.error).toMatch(/Không thể kết nối/);
		expect(controller.turns).toHaveLength(2);

		const retried = await controller.retryLast();
		expect(retried?.answer?.conclusion).toBe('Câu trả lời sau khi thử lại');
		expect(controller.error).toBe('');
		expect(controller.turns).toHaveLength(4);
		const failedBody = send.mock.calls[1]?.[0];
		const retryBody = send.mock.calls[2]?.[0];
		expect(retryBody?.text).toBe('Câu hỏi 2');
		expect(retryBody?.conversationId).toBe('conv-1');
		expect(retryBody?.clientMessageId).toBe(failedBody?.clientMessageId);
		expect(typeof retryBody?.clientMessageId).toBe('string');
	});

	it('shows an offline error without queueing and allows retry once back online', async () => {
		let online = false;
		const send = vi.fn().mockResolvedValue({
			kind: 'ANSWER',
			conversationId: 'conv-1',
			messageId: 'msg-2',
			answer: { text: 'Đã trả lời khi có mạng', answerKind: 'FALLBACK', citations: [] },
		} satisfies AssistantResponse);
		const controller = createAiCenterController(
			fakeClient({ sendAssistantMessage: send as ApiClient['sendAssistantMessage'] }),
			{ isOnline: () => online },
		);

		await controller.sendMessage('Gõ chữ khi offline');
		expect(send).not.toHaveBeenCalled();
		expect(controller.error).toMatch(/Không thể kết nối/);
		expect(controller.turns).toHaveLength(0);

		online = true;
		const retried = await controller.retryLast();
		expect(retried?.kind).toBe('ANSWER');
		expect(send).toHaveBeenCalledTimes(1);
		expect(controller.error).toBe('');
	});

	it('loads history, opens an old conversation and maps stored ASSISTANT kinds', async () => {
		const detail: AdvisoryConversationDetail = {
			conversation: {
				id: 'conv-old',
				householdId: 'hh-1',
				context: {},
				status: 'ACTIVE',
				createdAt: '2026-12-18T09:00:00.000Z',
				updatedAt: '2026-12-18T10:00:00.000Z',
			},
			messages: [
				{
					id: 'u1',
					conversationId: 'conv-old',
					role: 'USER',
					content: 'Sâu tơ trên cải ngọt?',
					modality: 'TEXT',
					citations: [],
					createdAt: '2026-12-18T09:00:01.000Z',
				},
				{
					id: 'a1',
					conversationId: 'conv-old',
					role: 'ASSISTANT',
					content: 'Theo tri thức đã duyệt.\n• Bắt sâu thủ công',
					modality: 'TEXT',
					citations: [
						{
							knowledgeItemId: 'kb-1',
							title: 'Phòng trừ sâu tơ trên cải ngọt',
							chunkId: 'chunk-1',
							version: 1,
						},
					],
					answerLogId: 'ans-1',
					metadata: {
						assistantResponse: {
							kind: 'ANSWER',
							conversationId: 'conv-old',
							answer: {
								text: 'Theo tri thức đã duyệt.\n• Bắt sâu thủ công',
								answerKind: 'GROUNDED',
								citations: [
									{
										knowledgeItemId: 'kb-1',
										title: 'Phòng trừ sâu tơ trên cải ngọt',
										chunkId: 'chunk-1',
										version: 1,
									},
								],
							},
						},
					},
					createdAt: '2026-12-18T09:00:02.000Z',
				},
				{
					id: 'u2',
					conversationId: 'conv-old',
					role: 'USER',
					content: 'Hôm nay trồng 1 luống cải ngọt',
					modality: 'VOICE',
					citations: [],
					createdAt: '2026-12-18T09:01:00.000Z',
				},
				{
					id: 'a2',
					conversationId: 'conv-old',
					role: 'ASSISTANT',
					content: 'Đã tạo đề xuất để bạn xem lại và xác nhận.',
					modality: 'TEXT',
					citations: [],
					metadata: {
						assistantResponse: {
							kind: 'PROPOSAL',
							conversationId: 'conv-old',
							captureSessionId: 'cap-9',
							draftVersion: 3,
							answer: {
								text: 'Đã tạo đề xuất để bạn xem lại và xác nhận.',
								answerKind: 'ESCALATE',
								citations: [],
							},
						},
					},
					createdAt: '2026-12-18T09:01:01.000Z',
				},
				{
					id: 'u3',
					conversationId: 'conv-old',
					role: 'USER',
					content: 'ừm',
					modality: 'TEXT',
					citations: [],
					createdAt: '2026-12-18T09:02:00.000Z',
				},
				{
					id: 'a3',
					conversationId: 'conv-old',
					role: 'ASSISTANT',
					content: 'Bạn muốn hỏi thông tin hay ghi nhận việc chăm sóc?',
					modality: 'TEXT',
					citations: [],
					metadata: {
						assistantResponse: {
							kind: 'CLARIFY',
							conversationId: 'conv-old',
							clarification: {
								question: 'Bạn muốn hỏi thông tin hay ghi nhận việc chăm sóc?',
								options: [
									{ value: 'ask_question', label: 'Hỏi thông tin' },
									{ value: 'capture', label: 'Ghi nhận việc chăm sóc' },
								],
							},
						},
					},
					createdAt: '2026-12-18T09:02:01.000Z',
				},
				{
					id: 'u4',
					conversationId: 'conv-old',
					role: 'USER',
					content: 'Phun thuốc liều bao nhiêu?',
					modality: 'TEXT',
					citations: [],
					createdAt: '2026-12-18T09:03:00.000Z',
				},
				{
					id: 'a4',
					conversationId: 'conv-old',
					role: 'ASSISTANT',
					content: 'Mình không kê liều thuốc.',
					modality: 'TEXT',
					citations: [],
					metadata: {
						assistantResponse: {
							kind: 'BLOCKED',
							conversationId: 'conv-old',
							blockedReason: 'PRESCRIPTION_NOT_ALLOWED',
							answer: {
								text: 'Mình không kê liều thuốc.',
								answerKind: 'REFUSED',
								citations: [],
							},
						},
					},
					createdAt: '2026-12-18T09:03:01.000Z',
				},
			],
		};
		const list = vi.fn().mockResolvedValue([detail.conversation]);
		const get = vi.fn().mockResolvedValue(detail);
		const controller = createAiCenterController(
			fakeClient({
				listAdvisoryConversations: list as ApiClient['listAdvisoryConversations'],
				getAdvisoryConversation: get as ApiClient['getAdvisoryConversation'],
			}),
		);

		await controller.loadHistory();
		expect(controller.history).toHaveLength(1);
		expect(controller.historyError).toBe('');
		const firstHistory = controller.history[0];
		if (!firstHistory) throw new Error('Expected conversation');
		expect(historyItemFromConversation(firstHistory)).toMatchObject({
			id: 'conv-old',
			contextLabel: 'Đang mở',
		});

		expect(await controller.openConversation('conv-old')).toBe(true);
		expect(get).toHaveBeenCalledWith('conv-old');
		expect(controller.conversationId).toBe('conv-old');
		expect(controller.turns).toHaveLength(8);
		expect(controller.turns[1]).toMatchObject({
			role: 'assistant',
			kind: 'ANSWER',
			answer: { answerKind: 'GROUNDED' },
		});
		expect(controller.turns[1]?.answer?.sources?.[0]?.chunkId).toBe('chunk-1');
		expect(controller.turns[3]).toMatchObject({
			kind: 'PROPOSAL',
			captureSessionId: 'cap-9',
			draftVersion: 3,
		});
		expect(controller.turns[5]?.clarification?.options.map((option) => option.label)).toEqual([
			'Hỏi thông tin',
			'Ghi nhận việc chăm sóc',
		]);
		expect(controller.turns[7]).toMatchObject({
			kind: 'BLOCKED',
			blockedReason: 'PRESCRIPTION_NOT_ALLOWED',
		});
	});

	it('reports history and conversation load errors', async () => {
		const controller = createAiCenterController(
			fakeClient({
				listAdvisoryConversations: vi
					.fn()
					.mockRejectedValue(
						new TypeError('Failed to fetch'),
					) as ApiClient['listAdvisoryConversations'],
				getAdvisoryConversation: vi
					.fn()
					.mockRejectedValueOnce(new TypeError('Failed to fetch'))
					.mockResolvedValueOnce({
						conversation: {
							id: 'conv-1',
							householdId: 'hh-1',
							context: {},
							status: 'ACTIVE',
							createdAt: '2026-12-18T09:00:00.000Z',
							updatedAt: '2026-12-18T10:00:00.000Z',
						},
						messages: [],
					} satisfies AdvisoryConversationDetail) as ApiClient['getAdvisoryConversation'],
			}),
		);

		await controller.loadHistory();
		expect(controller.historyError).toMatch(/Không thể kết nối/);

		expect(await controller.openConversation('conv-1')).toBe(false);
		expect(controller.conversationError).toMatch(/Không thể kết nối/);

		expect(await controller.openConversation('conv-1')).toBe(true);
		expect(controller.conversationError).toBe('');
		expect(controller.turns).toEqual([]);
	});
});
