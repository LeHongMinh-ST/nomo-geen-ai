import { randomUUID } from 'node:crypto';
import { expect, test } from '../fixtures';
import { API_BASE_URL, loginAdmin, openVoiceAssistant, sendAssistantMessage } from '../helpers';

interface BillingMe {
	enforced: boolean;
	plan: { code: string; name: string };
	usage: {
		QUESTION: { used: number; limit: number | null; resetsOn: string | null };
		SCAN: { used: number; limit: number | null; resetsOn: string | null };
	};
	pending: { planId: string; planName: string; months: number } | null;
}

interface BillingPlanItem {
	id: string;
	code: string;
	monthlyPriceVnd: number;
}

async function billingMe(
	request: Parameters<typeof loginAdmin>[0],
	accessToken: string,
): Promise<BillingMe> {
	const response = await request.get(`${API_BASE_URL}/billing/me`, {
		headers: { authorization: `Bearer ${accessToken}` },
	});
	expect(response.ok()).toBe(true);
	return (await response.json()) as BillingMe;
}

test.describe('Thuê bao và hạn mức AI', () => {
	test('@billing hết lượt → xem gói → admin kích hoạt trực tiếp → hỏi tiếp', async ({
		page,
		authSession,
		request,
	}) => {
		const before = await billingMe(request, authSession.accessToken);
		if (!before.enforced) {
			throw new Error(
				'QUOTA_ENFORCED phải là true khi chạy nhóm @billing; server cần chạy lại với QUOTA_ENFORCED=true.',
			);
		}
		expect(before.plan.code).toBe('FREE');
		expect(before.usage.QUESTION).toMatchObject({ used: 0, limit: 1 });

		await openVoiceAssistant(page);
		const run = randomUUID();
		const first = await sendAssistantMessage(page, `Sâu tơ trên cải ngọt xử lý thế nào? mã ${run}`);
		expect(first.response.status()).toBe(200);
		expect(first.body.kind).toBe('ANSWER');
		const exhausted = await billingMe(request, authSession.accessToken);
		expect(exhausted.usage.QUESTION.used).toBe(1);

		const second = await sendAssistantMessage(
			page,
			`Bệnh đốm lá trên cà chua xử lý thế nào? mã ${run}`,
		);
		expect(second.response.status()).toBe(200);
		expect(second.body.answer?.answerKind).toBe('FALLBACK');
		expect(second.body.answer?.quota).toMatchObject({
			kind: 'QUESTION',
			used: 1,
			limit: 1,
		});

		// Logging, reminders and safety endpoints remain available when quota is exhausted.
		for (const path of [
			'/notifications',
			'/care/today',
			'/farm-records/events',
			'/safety/status',
		]) {
			const response = await request.get(`${API_BASE_URL}${path}`, {
				headers: { authorization: `Bearer ${authSession.accessToken}` },
			});
			expect(response.status()).toBe(200);
		}

		const viewPlan = page.getByRole('link', { name: 'Xem gói' }).last();
		await expect(viewPlan).toBeVisible();
		await viewPlan.click();
		await expect(page).toHaveURL(/\/profile\/plan$/);
		await expect(page.getByRole('heading', { name: 'Gói của tôi' })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Các gói dịch vụ' })).toBeVisible();
		await expect(page.getByText('70 câu hỏi · 50 lượt quét')).toBeVisible();
		await expect(
			page.getByText(
				'Để đăng ký hoặc đổi gói, vui lòng liên hệ quản trị viên NomoGreen qua hotline 1800 6868.',
			),
		).toBeVisible();
		await expect(page.getByRole('button', { name: 'Tôi đã chuyển khoản' })).toHaveCount(0);

		const admin = await loginAdmin(request, 'ADMIN');
		const adminHeaders = { authorization: `Bearer ${admin.accessToken}` };
		const plansResponse = await request.get(`${API_BASE_URL}/billing/plans`, {
			headers: { authorization: `Bearer ${authSession.accessToken}` },
		});
		expect(plansResponse.ok()).toBe(true);
		const plansBody = (await plansResponse.json()) as { plans: BillingPlanItem[] };
		const plan = plansBody.plans.find((item) => item.code === 'CO-BAN');
		if (!plan) throw new Error('Không tìm thấy gói CO-BAN');

		const assigned = await request.post(
			`${API_BASE_URL}/admin/households/${authSession.household.householdId}/subscriptions`,
			{
				headers: adminHeaders,
				data: {
					planId: plan.id,
					months: 1,
					amountVnd: plan.monthlyPriceVnd,
					note: 'E2E quản trị viên kích hoạt trực tiếp',
				},
			},
		);
		expect(assigned.status()).toBe(201);
		const activeMe = await billingMe(request, authSession.accessToken);
		expect(activeMe.pending).toBeNull();
		expect(activeMe.plan.code).not.toBe('FREE');
		expect(activeMe.usage.QUESTION.used).toBe(0);
		expect(activeMe.usage.QUESTION.limit).toBeGreaterThan(1);

		await openVoiceAssistant(page);
		const third = await sendAssistantMessage(page, `Tưới nước cho rau ăn lá thế nào? mã ${run}`);
		expect(third.response.status()).toBe(200);
		expect(third.body.answer?.quota).toBeUndefined();
		const afterAnswer = await billingMe(request, authSession.accessToken);
		expect(afterAnswer.usage.QUESTION.used).toBe(1);
	});
});
