import { describe, expect, it } from 'vitest';
import type {
	AdvisoryConversationDetail,
	AdvisoryConversationMessage,
	AskAdvisoryQuestionResponse,
} from '#lib/kernel/api';
import {
	answerSpeechText,
	conversationTitle,
	mapAdvisoryCitations,
	toAiAnswerData,
	toConversationAnswerData,
} from '../advisory';

const groundedResponse: AskAdvisoryQuestionResponse = {
	conversationId: 'conv-1',
	answerId: 'ans-1',
	answer: {
		text: 'Theo tri thức đã duyệt “Phòng trừ sâu tơ trên cải ngọt”: Tóm tắt.\n• Bắt sâu thủ công\n• Luân canh cây khác họ',
		answerKind: 'GROUNDED',
		citations: [
			{
				knowledgeItemId: 'kb-1',
				version: 1,
				title: 'Phòng trừ sâu tơ trên cải ngọt',
				chunkId: 'legacy:kb-1@1',
			},
		],
		modelVersion: 'local-extractive-v1',
		promptVersion: 'local.v1',
		kbVersion: 'kb-1@1',
	},
};

describe('advisory mapping', () => {
	it('maps a grounded answer with steps, disclaimer and citation by chunkId', () => {
		const data = toAiAnswerData(groundedResponse, 'Sâu tơ trên cải ngọt xử lý thế nào?');

		expect(data.answerKind).toBe('GROUNDED');
		expect(data.question).toBe('Sâu tơ trên cải ngọt xử lý thế nào?');
		expect(data.conclusion).toContain('Phòng trừ sâu tơ trên cải ngọt');
		expect(data.details).toEqual(['Bắt sâu thủ công', 'Luân canh cây khác họ']);
		expect(data.sources).toEqual([
			{
				title: 'Phòng trừ sâu tơ trên cải ngọt',
				subtitle: 'Phiên bản 1',
				chunkId: 'legacy:kb-1@1',
				version: 1,
				knowledgeItemId: 'kb-1',
			},
		]);
		expect(data.disclaimer).toMatch(/nguồn đã kiểm duyệt/);
		expect(answerSpeechText(data)).toContain('Bắt sâu thủ công');
	});

	it('keeps FALLBACK answers ungrounded with no fabricated sources', () => {
		const data = toAiAnswerData(
			{
				conversationId: 'conv-2',
				answerId: 'ans-2',
				answer: {
					text: 'Hiện chưa có dữ liệu đã được duyệt cho câu hỏi này.',
					answerKind: 'FALLBACK',
					citations: [],
					modelVersion: 'policy.v1',
					promptVersion: 'advisory-fallback.v1',
					kbVersion: 'none',
				},
			},
			'Giá tiêu hôm nay?',
		);

		expect(data.answerKind).toBe('FALLBACK');
		expect(data.details).toBeUndefined();
		expect(data.sources).toBeUndefined();
		// The answer already says so; a second grey line only repeated it.
		expect(data.disclaimer).toBeUndefined();
	});

	it('ignores malformed citations and keeps only valid chunk ids', () => {
		expect(
			mapAdvisoryCitations([
				{ title: 'Nguồn A', version: 2, chunkId: 'chunk-a' },
				{ chunkId: 'missing-title' },
				null,
				'bad',
			]),
		).toEqual([
			{
				title: 'Nguồn A',
				subtitle: 'Phiên bản 2',
				chunkId: 'chunk-a',
				version: 2,
			},
		]);
		expect(mapAdvisoryCitations('not-an-array')).toEqual([]);
	});

	it('maps stored assistant messages and conversation summaries', () => {
		const message: AdvisoryConversationMessage = {
			id: 'msg-2',
			conversationId: 'conv-1',
			role: 'ASSISTANT',
			content: 'Kết luận ngắn\n• Bước 1',
			modality: 'TEXT',
			citations: [
				{
					knowledgeItemId: 'kb-1',
					version: 1,
					title: 'Nguồn A',
					chunkId: 'chunk-a',
				},
			],
			metadata: { answerKind: 'GROUNDED' },
			answerLogId: 'ans-1',
			createdAt: '2026-12-17T10:00:00.000Z',
		};
		const detail: AdvisoryConversationDetail = {
			conversation: {
				id: 'conv-1',
				householdId: 'hh-1',
				context: {},
				status: 'ACTIVE',
				createdAt: '2026-12-17T10:00:00.000Z',
				updatedAt: '2026-12-17T10:00:00.000Z',
			},
			messages: [
				{
					id: 'msg-1',
					conversationId: 'conv-1',
					role: 'USER',
					content: 'Sâu tơ trên cải ngọt?',
					modality: 'TEXT',
					citations: [],
					createdAt: '2026-12-17T09:59:59.000Z',
				},
				message,
			],
		};

		expect(conversationTitle(detail)).toBe('Sâu tơ trên cải ngọt?');
		const data = toConversationAnswerData(message, 'Sâu tơ trên cải ngọt?');
		expect(data.answerKind).toBe('GROUNDED');
		expect(data.details).toEqual(['Bước 1']);
		expect(data.sources?.[0]?.chunkId).toBe('chunk-a');
	});

	it('labels web citations as unapproved in a fresh answer and history', () => {
		const webCitation = {
			title: 'Tin nông nghiệp',
			url: 'https://example.com/nong-nghiep',
			source: 'web',
		};
		const data = toAiAnswerData(
			{
				conversationId: 'conv-web',
				answerId: 'ans-web',
				answer: {
					text: 'Giá cà phê hôm nay tăng nhẹ.',
					answerKind: 'GROUNDED',
					citations: [webCitation],
					modelVersion: 'deepseek-flash',
					promptVersion: 'web.v1',
					kbVersion: 'web',
				},
			},
			'Giá cà phê hôm nay?',
		);
		expect(data.sources).toEqual([
			{
				title: 'Tin nông nghiệp',
				url: 'https://example.com/nong-nghiep',
				source: 'web',
			},
		]);
		expect(data.disclaimer).toMatch(/chưa được NomoGreen kiểm duyệt/);

		const history = toConversationAnswerData(
			{
				id: 'msg-web',
				conversationId: 'conv-web',
				role: 'ASSISTANT',
				content: 'Giá cà phê hôm nay tăng nhẹ.',
				modality: 'TEXT',
				citations: [webCitation],
				metadata: { answerKind: 'GROUNDED' },
				createdAt: '2026-12-24T10:00:00.000Z',
			},
			'Giá cà phê hôm nay?',
		);
		expect(history.disclaimer).toMatch(/chưa được NomoGreen kiểm duyệt/);
	});

	it('keeps quota signal when reopening a limited answer from history', () => {
		const message: AdvisoryConversationMessage = {
			id: 'msg-quota',
			conversationId: 'conv-1',
			role: 'ASSISTANT',
			content: 'Bạn đã dùng hết lượt hỏi miễn phí. Chọn gói để hỏi tiếp nhé.',
			modality: 'TEXT',
			citations: [],
			metadata: {
				quota: { kind: 'QUESTION', used: 1, limit: 1, resetsOn: null },
			},
			createdAt: '2026-12-18T10:00:00.000Z',
		};
		const data = toConversationAnswerData(message, 'Sâu tơ?');
		expect(data.quota).toEqual({ kind: 'QUESTION', used: 1, limit: 1, resetsOn: null });
		expect(data.conclusion).toContain('hết lượt hỏi miễn phí');
	});

	it('renders source scope and updated date in citation subtitles (P4.2)', () => {
		const sources = mapAdvisoryCitations([
			{
				knowledgeItemId: 'kb-region',
				version: 2,
				title: 'Xử lý mưa lớn tại Hà Nội',
				chunkId: 'chunk-1',
				scope: { regionCodes: ['01'] },
				updatedAt: '2026-12-18T00:00:00.000Z',
			},
			{
				knowledgeItemId: 'kb-all',
				version: 1,
				title: 'Tưới nước cho rau ăn lá',
				scope: { all: true },
			},
		]);
		expect(sources[0]?.subtitle).toBe('Phiên bản 2 · Cấp tỉnh 01 · Cập nhật 18/12/2026');
		expect(sources[1]?.subtitle).toBe('Phiên bản 1 · Toàn quốc');
	});

	it('formats commune-level scope from two-level admin codes', () => {
		const sources = mapAdvisoryCitations([
			{
				knowledgeItemId: 'kb-commune',
				version: 3,
				title: 'Phòng trừ sâu tơ tại xã Ba Đình',
				chunkId: 'chunk-commune',
				scope: { communeCodes: ['00004'], regionCodes: ['01'] },
				updatedAt: '2026-12-20T00:00:00.000Z',
				kind: 'PEST_DISEASE',
				sources: [{ title: 'Hướng dẫn IPM rau ăn lá' }],
			},
		]);
		expect(sources[0]?.subtitle).toBe(
			'Phiên bản 3 · Cấp xã 00004 · Cấp tỉnh 01 · Cập nhật 20/12/2026',
		);
	});
});
