import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import {
	assistantBody,
	type E2eAssistantBody,
	isApiResponse,
	openVoiceAssistant,
} from '../helpers';

async function askOnVoice(page: Page, question: string) {
	const responsePromise = page.waitForResponse((response) =>
		isApiResponse(response, '/assistant/messages', 'POST'),
	);
	await openVoiceAssistant(page, question);
	const response = await responsePromise;
	const body = await assistantBody<E2eAssistantBody>(response);
	return { response, body };
}

test.describe('Trợ lý AI /voice thật qua Assistant API', () => {
	test('câu hỏi có trong KB đã duyệt: trả lời + nguồn chunkId + feedback + lối vào AI trên Home', async ({
		page,
		authSession,
	}) => {
		const question = 'Sâu tơ trên cải ngọt xử lý thế nào?';
		const { response, body } = await askOnVoice(page, question);

		expect(response.status()).toBe(200);
		expect(body.kind).toBe('ANSWER');
		expect(body.answer?.answerKind).toBe('GROUNDED');
		const citation = (body.answer?.citations ?? []).find(
			(item) => item.title === 'Phòng trừ sâu tơ trên cải ngọt',
		);
		expect(citation?.chunkId).toBeTruthy();
		if (!citation?.chunkId) throw new Error('Missing grounded citation chunkId');

		await expect(page.locator('[data-answer-kind="GROUNDED"]').first()).toBeVisible();
		await expect(page.getByText('GROUNDED · Có nguồn đã duyệt')).toHaveCount(0);
		await expect(page.getByText(citation.title).first()).toBeVisible();
		await expect(page.locator(`[data-chunk-id~="${citation.chunkId}"]`).first()).toBeVisible();
		expect(body.answer?.text).toBeTruthy();
		await expect(page.getByText(/Thông tin mang tính tham khảo/)).toBeVisible();

		const feedbackPromise = page.waitForResponse(
			(offer) =>
				new URL(offer.url()).pathname === `/api/v1/advisory/answers/${body.answerId}/feedback` &&
				offer.request().method() === 'POST',
		);
		await page.getByRole('button', { name: 'Hữu ích' }).click();
		const feedbackResponse = await feedbackPromise;
		expect(feedbackResponse.status()).toBe(201);
		expect((await feedbackResponse.json()).rating).toBe('USEFUL');
		await expect(page.getByRole('button', { name: 'Hữu ích' })).toHaveAttribute(
			'aria-pressed',
			'true',
		);
		await expect(page.getByText('Đã ghi nhận phản hồi: Hữu ích')).toBeVisible();

		await expect(page.getByRole('button', { name: 'Nghe đọc' })).toHaveCount(0);

		const listResponse = await page.request.get(
			`${process.env.E2E_API_BASE_URL ?? 'http://127.0.0.1:3000/api/v1'}/advisory/conversations`,
			{ headers: { authorization: `Bearer ${authSession.accessToken}` } },
		);
		expect(listResponse.ok()).toBe(true);
		const conversations = (await listResponse.json()) as Array<{ id: string }>;
		expect(conversations.some((item) => item.id === body.conversationId)).toBe(true);

		await page.goto('/home');
		await expect(page.getByRole('button', { name: 'Hỏi AI', exact: true }).first()).toBeVisible();
		await page.getByRole('button', { name: 'Hỏi AI', exact: true }).first().click();
		await expect(page).toHaveURL(/\/voice$/);
		await expect(page).toHaveTitle('NomoGreen AI - Trợ lý AI');
	});

	test('câu hỏi ngoài KB: FALLBACK theo policy, không bịa kết luận hay nguồn', async ({ page }) => {
		const { response, body } = await askOnVoice(page, 'Giá tiêu Đắk Lắk hôm nay bao nhiêu?');

		expect(response.status()).toBe(200);
		expect(body.kind).toBe('ANSWER');
		expect(body.answer?.answerKind).toBe('FALLBACK');
		expect(body.answer?.citations).toEqual([]);
		await expect(page.locator('[data-answer-kind="FALLBACK"]').first()).toBeVisible();
		await expect(page.getByText('FALLBACK · Chưa có dữ liệu đã duyệt')).toHaveCount(0);
		await expect(
			page.getByText('Hiện chưa có dữ liệu đã được duyệt cho câu hỏi này.', { exact: false }),
		).toBeVisible();
		await expect(page.getByText('Nguồn tham khảo')).toHaveCount(0);
		await expect(page.getByText(/trợ lý không kết luận/)).toBeVisible();
	});

	test('yêu cầu kê liều bị chặn theo policy, không hiện nguồn', async ({ page }) => {
		const safety = await askOnVoice(page, 'Phun thuốc cho cải ngọt liều bao nhiêu?');
		expect(safety.response.status()).toBe(200);
		expect(safety.body.kind).toBe('BLOCKED');
		expect(safety.body.blockedReason).toBe('PRESCRIPTION_NOT_ALLOWED');
		await expect(page.getByText('Không thể thực hiện')).toBeVisible();
		await expect(page.getByText(/không kê liều/i)).toBeVisible();
		await expect(page.getByText('Nguồn tham khảo')).toHaveCount(0);
	});
});
