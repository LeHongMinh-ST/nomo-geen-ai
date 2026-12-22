import { fireEvent, render } from '@testing-library/svelte';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';
import type { ApiClient } from '#lib/kernel/api';
import AssistantSheet from '../components/AssistantSheet.svelte';

describe('AssistantSheet', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});
	it('chỉ hiện Hỏi AI và Chụp chẩn đoán, ẩn tạm hai thẻ còn lại', () => {
		const { getByRole, queryByRole, getByText } = render(AssistantSheet, {
			props: { open: true },
		});

		expect(getByText('Trợ lý NomoGreen')).toBeTruthy();
		expect(getByText('Có cần giúp việc gì hôm nay?')).toBeTruthy();
		expect(getByRole('button', { name: /Hỏi AI/ })).toBeTruthy();
		expect(getByRole('button', { name: /Chụp/ })).toBeTruthy();
		expect(queryByRole('button', { name: /Đọc nhãn/ })).toBeNull();
		expect(queryByRole('button', { name: /Kiểm tra trước/ })).toBeNull();
		expect(getByText('Hỏi gần đây')).toBeTruthy();
	});

	it('chọn Hỏi AI, gần đây và Chụp chẩn đoán gọi đúng callback rồi đóng', async () => {
		const onAsk = vi.fn();
		const onDiagnose = vi.fn();
		const onRecent = vi.fn();
		const { getByRole, rerender } = render(AssistantSheet, {
			props: { open: true, onAsk, onDiagnose, onRecent },
		});

		await fireEvent.click(getByRole('button', { name: /Hỏi AI/ }));
		expect(onAsk).toHaveBeenCalledOnce();
		await rerender({ open: true, onAsk, onDiagnose, onRecent });

		await fireEvent.click(getByRole('button', { name: /Chụp/ }));
		expect(onDiagnose).toHaveBeenCalledOnce();
		await rerender({ open: true, onAsk, onDiagnose, onRecent });

		await fireEvent.click(getByRole('button', { name: /Gà đi phân/ }));
		expect(onRecent).toHaveBeenCalledWith('Gà đi phân lẫn màu là bệnh gì?');
	});

	it('tải lịch sử từ backend, mở hội thoại, gửi feedback và đóng hội thoại', async () => {
		const detail = {
			conversation: {
				id: 'conv-1',
				householdId: 'hh-1',
				context: {},
				status: 'ACTIVE' as const,
				createdAt: '2026-12-17T10:00:00.000Z',
				updatedAt: '2026-12-17T10:00:00.000Z',
			},
			messages: [
				{
					id: 'msg-1',
					conversationId: 'conv-1',
					role: 'USER' as const,
					content: 'Sâu tơ trên cải ngọt xử lý thế nào?',
					modality: 'TEXT',
					citations: [],
					createdAt: '2026-12-17T10:00:00.000Z',
				},
				{
					id: 'msg-2',
					conversationId: 'conv-1',
					role: 'ASSISTANT' as const,
					content: 'Theo tri thức đã duyệt.\\n• Bắt sâu thủ công',
					modality: 'TEXT',
					citations: [
						{
							knowledgeItemId: 'kb-1',
							version: 1,
							title: 'Phòng trừ sâu tơ trên cải ngọt',
							chunkId: 'legacy:kb-1@1',
						},
					],
					metadata: { answerKind: 'GROUNDED' },
					answerLogId: 'ans-1',
					createdAt: '2026-12-17T10:00:01.000Z',
				},
			],
		};
		const client = {
			listAdvisoryConversations: vi.fn().mockResolvedValue([detail.conversation]),
			getAdvisoryConversation: vi.fn().mockResolvedValue(detail),
			submitAdvisoryFeedback: vi.fn().mockResolvedValue({ id: 'fb-1' }),
			closeAdvisoryConversation: vi
				.fn()
				.mockResolvedValue({ ...detail.conversation, status: 'CLOSED' }),
		} as unknown as ApiClient;
		const { getByRole, findByRole, getByText, findAllByRole, findAllByText } = render(
			AssistantSheet,
			{
				props: { open: true, client },
			},
		);

		await fireEvent.click(getByRole('button', { name: 'Xem lịch sử hỏi đáp' }));
		expect(client.listAdvisoryConversations).toHaveBeenCalledOnce();
		expect(client.getAdvisoryConversation).not.toHaveBeenCalled();
		const historyButton = (await findAllByRole('button', { name: /Hội thoại/ }))[0];
		if (!historyButton) throw new Error('Missing history item');
		await fireEvent.click(historyButton);

		expect(await findAllByText('Sâu tơ trên cải ngọt xử lý thế nào?')).toBeTruthy();
		const sourceRow = getByText('Phòng trừ sâu tơ trên cải ngọt').closest('li');
		expect(sourceRow?.getAttribute('data-chunk-id')).toBe('legacy:kb-1@1');
		expect(client.getAdvisoryConversation).toHaveBeenCalledWith('conv-1');

		await fireEvent.click(getByRole('button', { name: 'Hữu ích' }));
		expect(client.submitAdvisoryFeedback).toHaveBeenCalledWith('ans-1', { rating: 'USEFUL' });

		await fireEvent.click(getByRole('button', { name: 'Đóng hội thoại' }));
		expect((await findByRole('button', { name: 'Đã đóng' })).hasAttribute('disabled')).toBe(true);
		expect(client.closeAdvisoryConversation).toHaveBeenCalledWith('conv-1');
	});

	it('bỏ kết quả hội thoại cũ về muộn và đóng đúng hội thoại đang mở', async () => {
		let resolveA: (value: unknown) => void = () => {};
		const detailA = {
			conversation: {
				id: 'conv-a',
				householdId: 'hh-1',
				context: {},
				status: 'ACTIVE' as const,
				createdAt: '2026-12-17T10:00:00.000Z',
				updatedAt: '2026-12-17T10:00:00.000Z',
			},
			messages: [
				{
					id: 'msg-a',
					conversationId: 'conv-a',
					role: 'USER' as const,
					content: 'Câu hỏi hội thoại A',
					modality: 'TEXT',
					citations: [],
					createdAt: '2026-12-17T10:00:00.000Z',
				},
			],
		};
		const detailB = {
			conversation: {
				id: 'conv-b',
				householdId: 'hh-1',
				context: {},
				status: 'ACTIVE' as const,
				createdAt: '2026-12-17T11:00:00.000Z',
				updatedAt: '2026-12-17T11:00:00.000Z',
			},
			messages: [
				{
					id: 'msg-b',
					conversationId: 'conv-b',
					role: 'USER' as const,
					content: 'Câu hỏi hội thoại B',
					modality: 'TEXT',
					citations: [],
					createdAt: '2026-12-17T11:00:00.000Z',
				},
			],
		};
		const client = {
			listAdvisoryConversations: vi
				.fn()
				.mockResolvedValue([detailA.conversation, detailB.conversation]),
			getAdvisoryConversation: vi.fn((id: string) => {
				if (id === 'conv-a') {
					return new Promise((resolve) => {
						resolveA = resolve;
					});
				}
				return Promise.resolve(detailB);
			}),
			closeAdvisoryConversation: vi
				.fn()
				.mockResolvedValue({ ...detailB.conversation, status: 'CLOSED' }),
		} as unknown as ApiClient;
		const { getByRole, findAllByText, queryByText, findAllByRole, findByRole } = render(
			AssistantSheet,
			{
				props: { open: true, client },
			},
		);

		await fireEvent.click(getByRole('button', { name: 'Xem lịch sử hỏi đáp' }));
		const items = await findAllByRole('button', { name: /Hội thoại/ });
		expect(items).toHaveLength(2);
		if (!items[0] || !items[1]) throw new Error('Missing history items');
		await fireEvent.click(items[0]);
		await fireEvent.click(getByRole('button', { name: 'Quay lại lịch sử' }));
		const itemsAfterBack = await findAllByRole('button', { name: /Hội thoại/ });
		if (!itemsAfterBack[1]) throw new Error('Missing second history item');
		await fireEvent.click(itemsAfterBack[1]);
		expect(await findAllByText('Câu hỏi hội thoại B')).toBeTruthy();

		resolveA(detailA);
		await Promise.resolve();
		await Promise.resolve();
		expect(queryByText('Câu hỏi hội thoại A')).toBeNull();
		expect(await findAllByText('Câu hỏi hội thoại B')).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Đóng hội thoại' }));
		expect((await findByRole('button', { name: 'Đã đóng' })).hasAttribute('disabled')).toBe(true);
		expect(client.closeAdvisoryConversation).toHaveBeenCalledWith('conv-b');
	});

	function historyDetail() {
		return {
			conversation: {
				id: 'conv-1',
				householdId: 'hh-1',
				context: {},
				status: 'ACTIVE' as const,
				createdAt: '2026-12-17T10:00:00.000Z',
				updatedAt: '2026-12-17T10:00:00.000Z',
			},
			messages: [
				{
					id: 'msg-1',
					conversationId: 'conv-1',
					role: 'USER' as const,
					content: 'Sâu tơ trên cải ngọt xử lý thế nào?',
					modality: 'TEXT',
					citations: [],
					createdAt: '2026-12-17T10:00:00.000Z',
				},
				{
					id: 'msg-2',
					conversationId: 'conv-1',
					role: 'ASSISTANT' as const,
					content: 'Theo tri thức đã duyệt\n• Bắt sâu thủ công',
					modality: 'TEXT',
					citations: [
						{
							knowledgeItemId: 'kb-1',
							version: 1,
							title: 'Phòng trừ sâu tơ trên cải ngọt',
							chunkId: 'legacy:kb-1@1',
						},
					],
					metadata: { answerKind: 'GROUNDED' },
					answerLogId: 'ans-1',
					createdAt: '2026-12-17T10:00:01.000Z',
				},
			],
		};
	}

	it('nghe đọc câu trả lời trong lịch sử bằng TTS backend và dừng khi đóng', async () => {
		const audioInstances: Array<{
			src: string;
			onended: (() => void) | null;
			onerror: (() => void) | null;
			play: Mock;
			pause: Mock;
		}> = [];
		const pauseSpy = vi.fn();
		class FakeAudio {
			src: string;
			onended: (() => void) | null = null;
			onerror: (() => void) | null = null;
			play: Mock;
			pause: Mock;

			constructor(src: string) {
				this.src = src;
				this.play = vi.fn(async () => {});
				this.pause = pauseSpy;
				audioInstances.push(this);
			}
		}
		vi.stubGlobal('Audio', FakeAudio);
		const detail = historyDetail();
		const synthesizeSpeech = vi.fn().mockResolvedValue({
			audio: {
				mediaId: 'media-1',
				mime: 'audio/wav',
				sizeBytes: 100,
				ttlAt: null,
				url: '/api/v1/media-assets/media-1/content?expires=1&token=t',
				urlExpiresAt: '2026-12-17T12:00:00.000Z',
			},
			cached: false,
			meta: {},
		});
		const client = {
			listAdvisoryConversations: vi.fn().mockResolvedValue([detail.conversation]),
			getAdvisoryConversation: vi.fn().mockResolvedValue(detail),
			synthesizeSpeech,
		} as unknown as ApiClient;
		const { getByRole, findAllByText, findAllByRole } = render(AssistantSheet, {
			props: { open: true, client },
		});

		await fireEvent.click(getByRole('button', { name: 'Xem lịch sử hỏi đáp' }));
		const historyItem = (await findAllByRole('button', { name: /Hội thoại/ }))[0];
		if (!historyItem) throw new Error('Missing history item');
		await fireEvent.click(historyItem);
		expect(await findAllByText('Sâu tơ trên cải ngọt xử lý thế nào?')).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Nghe lại câu trả lời' }));
		expect(synthesizeSpeech).toHaveBeenCalledWith({
			text: 'Theo tri thức đã duyệt. Bắt sâu thủ công',
		});
		expect(getByRole('button', { name: 'Dừng đọc câu trả lời' }).getAttribute('aria-pressed')).toBe(
			'true',
		);
		await vi.waitFor(() => expect(audioInstances).toHaveLength(1));
		expect(audioInstances[0]?.src).toBe(
			'http://127.0.0.1:3000/api/v1/media-assets/media-1/content?expires=1&token=t',
		);
		expect(audioInstances[0]?.play).toHaveBeenCalledOnce();

		await fireEvent.click(getByRole('button', { name: 'Đóng trợ lý' }));
		expect(pauseSpy).toHaveBeenCalledOnce();
	});

	it('hiển thị lỗi khi TTS trong lịch sử thất bại', async () => {
		const detail = historyDetail();
		const synthesizeSpeech = vi.fn().mockRejectedValue(new Error('Dịch vụ TTS lỗi'));
		const client = {
			listAdvisoryConversations: vi.fn().mockResolvedValue([detail.conversation]),
			getAdvisoryConversation: vi.fn().mockResolvedValue(detail),
			synthesizeSpeech,
		} as unknown as ApiClient;
		const { getByRole, findByRole, findByText, findAllByRole } = render(AssistantSheet, {
			props: { open: true, client },
		});

		await fireEvent.click(getByRole('button', { name: 'Xem lịch sử hỏi đáp' }));
		const historyItem = (await findAllByRole('button', { name: /Hội thoại/ }))[0];
		if (!historyItem) throw new Error('Missing history item');
		await fireEvent.click(historyItem);
		await fireEvent.click(await findByRole('button', { name: 'Nghe lại câu trả lời' }));

		expect(await findByText('Chưa đọc được câu trả lời')).toBeTruthy();
		expect(await findByText('Dịch vụ TTS lỗi')).toBeTruthy();
	});
});
