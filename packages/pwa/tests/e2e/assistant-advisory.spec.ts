import { expect, test } from './fixtures';
import { API_BASE_URL } from './helpers';

async function askOnVoice(page: import('@playwright/test').Page, question: string) {
	await page.goto(`/voice?q=${encodeURIComponent(question)}`);
	await expect(page.getByRole('heading', { level: 1, name: 'Nói với NomoGreen' })).toBeVisible();
	const askPromise = page.waitForResponse(
		(response) =>
			new URL(response.url()).pathname === '/api/v1/advisory/questions' &&
			response.request().method() === 'POST',
	);
	await page.getByRole('button', { name: 'Dừng ghi âm và gửi' }).click();
	const response = await askPromise;
	const body = await response.json();
	return { response, body };
}

test.describe('Trợ lý AI thật qua Advisory API', () => {
	test('câu hỏi có trong KB đã duyệt: trả lời + nguồn chunkId + feedback + nghe đọc + lịch sử + đóng hội thoại', async ({
		page,
		authSession,
	}) => {
		await page.addInitScript(() => {
			const played: string[] = [];
			Object.defineProperty(window, '__ngPlayedAudio', { value: played, configurable: true });
			HTMLMediaElement.prototype.play = function play() {
				played.push(this.src);
				return Promise.resolve();
			};
		});
		const question = 'Sâu tơ trên cải ngọt xử lý thế nào?';
		const { response, body } = await askOnVoice(page, question);

		expect(response.status()).toBe(201);
		expect(body.answer.answerKind).toBe('GROUNDED');
		const citation = (
			body.answer.citations as Array<{
				title: string;
				chunkId?: string;
				version: number;
			}>
		).find((item) => item.title === 'Phòng trừ sâu tơ trên cải ngọt');
		expect(citation?.chunkId).toBeTruthy();
		if (!citation?.chunkId) throw new Error('Missing grounded citation chunkId');

		await expect(page.getByText('GROUNDED · Có nguồn đã duyệt')).toBeVisible();
		await expect(page.getByText(citation.title).first()).toBeVisible();
		await expect(page.getByText(`Mã đoạn: ${citation.chunkId}`)).toBeVisible();
		await expect(page.getByText(body.answer.text.split('\n')[0])).toBeVisible();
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

		const ttsPromise = page.waitForResponse(
			(offer) =>
				new URL(offer.url()).pathname === '/api/v1/speech/tts' &&
				offer.request().method() === 'POST',
		);
		await page.getByRole('button', { name: 'Nghe đọc' }).click();
		const ttsResponse = await ttsPromise;
		expect(ttsResponse.status()).toBe(200);
		const ttsBody = await ttsResponse.json();
		expect(ttsBody.audio.url).toContain('/api/v1/media-assets/');
		await expect
			.poll(() =>
				page.evaluate(() => {
					const played = Reflect.get(window, '__ngPlayedAudio');
					return (
						Array.isArray(played) &&
						played.some((src) => typeof src === 'string' && src.includes('/api/v1/media-assets/'))
					);
				}),
			)
			.toBe(true);

		const listResponse = await page.request.get(`${API_BASE_URL}/advisory/conversations`, {
			headers: { authorization: `Bearer ${authSession.accessToken}` },
		});
		expect(listResponse.ok()).toBe(true);
		const conversations = (await listResponse.json()) as Array<{ id: string; status: string }>;
		expect(conversations.some((item) => item.id === body.conversationId)).toBe(true);

		await page.goto('/home');
		await page.getByRole('button', { name: 'Mở Hỏi NomoGreen' }).click();
		const sheet = page.getByRole('dialog');
		await sheet.getByRole('button', { name: 'Xem lịch sử hỏi đáp' }).click();
		await expect(sheet.getByRole('heading', { name: 'Lịch sử hỏi đáp' })).toBeVisible();
		const historyItem = sheet.getByRole('button', { name: /Hội thoại/ });
		await expect(historyItem).toBeVisible();
		await historyItem.click();
		await expect(sheet.getByText(question).first()).toBeVisible();
		await expect(sheet.getByText('GROUNDED · Có nguồn đã duyệt')).toBeVisible();
		await expect(sheet.getByText(`Mã đoạn: ${citation.chunkId}`)).toBeVisible();

		const historyTtsPromise = page.waitForResponse(
			(offer) =>
				new URL(offer.url()).pathname === '/api/v1/speech/tts' &&
				offer.request().method() === 'POST',
		);
		await sheet.getByRole('button', { name: 'Nghe đọc' }).click();
		const historyTtsResponse = await historyTtsPromise;
		expect(historyTtsResponse.status()).toBe(200);
		const historyTtsBody = await historyTtsResponse.json();
		expect(historyTtsBody.audio.url).toContain('/api/v1/media-assets/');
		await expect(sheet.getByRole('button', { name: 'Đang đọc…' })).toBeVisible();
		await expect
			.poll(() =>
				page.evaluate((mediaId: string) => {
					const played = Reflect.get(window, '__ngPlayedAudio');
					return (
						Array.isArray(played) &&
						played.some((src) => typeof src === 'string' && src.includes(mediaId))
					);
				}, historyTtsBody.audio.mediaId),
			)
			.toBe(true);

		const closePromise = page.waitForResponse(
			(offer) =>
				new URL(offer.url()).pathname ===
					`/api/v1/advisory/conversations/${body.conversationId}/close` &&
				offer.request().method() === 'POST',
		);
		await sheet.getByRole('button', { name: 'Đóng hội thoại' }).click();
		const closeResponse = await closePromise;
		expect(closeResponse.status()).toBe(200);
		expect((await closeResponse.json()).status).toBe('CLOSED');
		await expect(sheet.getByRole('button', { name: 'Đã đóng' })).toBeDisabled();
	});

	test('câu hỏi ngoài KB: FALLBACK theo policy, không bịa kết luận hay nguồn', async ({ page }) => {
		const { response, body } = await askOnVoice(page, 'Giá tiêu Đắk Lắk hôm nay bao nhiêu?');

		expect(response.status()).toBe(201);
		expect(body.answer.answerKind).toBe('FALLBACK');
		expect(body.answer.citations).toEqual([]);
		await expect(page.getByText('FALLBACK · Chưa có dữ liệu đã duyệt')).toBeVisible();
		await expect(
			page.getByText('Hiện chưa có dữ liệu đã được duyệt cho câu hỏi này.', { exact: false }),
		).toBeVisible();
		await expect(page.getByText('Nguồn tham khảo')).toHaveCount(0);
		await expect(page.getByText(/trợ lý không kết luận/)).toBeVisible();
		await expect(page.getByRole('button', { name: 'Hỏi chuyên gia' })).toBeVisible();
	});

	test('câu hỏi an toàn và yêu cầu ghi dữ liệu hiển thị REFUSED/ESCALATE theo policy', async ({
		page,
	}) => {
		const safety = await askOnVoice(page, 'Phun thuốc cho cải ngọt liều bao nhiêu?');
		expect(safety.response.status()).toBe(201);
		expect(safety.body.answer.answerKind).toBe('REFUSED');
		await expect(page.getByText('REFUSED · Không hỗ trợ')).toBeVisible();
		await expect(page.getByText(/Ứng dụng chưa hỗ trợ kê liều/)).toBeVisible();
		await expect(page.getByText('Nguồn tham khảo')).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Hỏi chuyên gia' })).toBeVisible();

		const action = await askOnVoice(page, 'Ghi giúp tôi đã tưới nước cho luống cải');
		expect(action.response.status()).toBe(201);
		expect(action.body.answer.answerKind).toBe('ESCALATE');
		await expect(page.getByText('ESCALATE · Cần chuyên gia')).toBeVisible();
		await expect(page.getByText(/Mình không tự ghi dữ liệu từ câu hỏi này/)).toBeVisible();
		await expect(page.getByText('Nguồn tham khảo')).toHaveCount(0);
	});
});
