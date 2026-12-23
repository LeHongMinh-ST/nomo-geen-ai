import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type {
	ApiClient,
	CaptureCommitResponse,
	CaptureSessionResponse,
	HouseholdResponse,
} from '#lib/kernel/api';
import { ApiError } from '#lib/kernel/api';
import ProposalCard from '../components/ProposalCard.svelte';

function householdSession(overrides: Partial<CaptureSessionResponse> = {}): CaptureSessionResponse {
	return {
		sessionId: 'sess-hh',
		state: 'CONFIRMING',
		draftVersion: 2,
		schemaVersion: 1,
		context: {},
		expiresAt: '2026-12-21T13:00:00.000Z',
		discardReason: null,
		assistantQuestion: null,
		options: [],
		drafts: [
			{
				draftId: 'draft-hh',
				operation: 'UPDATE',
				entityType: 'HOUSEHOLD_PROFILE',
				payload: {
					intent: 'update_household_profile',
					displayName: 'Nguyễn Thị Lan',
					provinceCode: '01',
					communeCode: '00004',
					goals: ['market_sale'],
					sensitiveGroups: ['children'],
				},
				fieldProvenance: [
					{
						path: 'displayName',
						value: 'Nguyễn Thị Lan',
						source: 'user_voice',
						status: 'confirmed',
					},
					{ path: 'goals', value: ['market_sale'], source: 'user_voice', status: 'confirmed' },
				],
				missingRequired: [],
				missingRecommended: [],
				warnings: [],
				status: 'AWAITING_CONFIRM',
			},
		],
		turns: [],
		...overrides,
	};
}

const commit: CaptureCommitResponse = {
	commitId: 'commit-1',
	sessionId: 'sess-hh',
	status: 'COMMITTED',
	createdRefs: [],
	idempotencyKey: 'capture-key',
	committedAt: '2026-12-21T12:00:00.000Z',
};

const householdResponse: HouseholdResponse = {
	household: {
		id: 'hh-1',
		ownerAccountId: 'acc-1',
		displayName: 'Lan',
		provinceCode: '01',
		communeCode: '00004',
		textScale: 'normal',
		voiceEnabled: true,
		notifyWeather: true,
		notifyDiagnosis: true,
		notifyCapture: true,
		reminderEnabled: true,
		quietHoursStart: null,
		quietHoursEnd: null,
		goals: ['family_food'],
		sensitiveGroups: [],
		status: 'ACTIVE',
		createdAt: '2026-12-01T00:00:00.000Z',
		updatedAt: '2026-12-01T00:00:00.000Z',
	},
	consents: [],
};

/** Label and value are separate elements; match the pair as it reads. */
const pair = (text: string) => (_: string, element: Element | null) =>
	element?.tagName === 'SPAN' &&
	element.textContent?.trim() === text &&
	!Array.from(element.children).some((child) => child.textContent?.trim() === text);

function fakeClient(overrides: Partial<ApiClient> = {}): ApiClient {
	return {
		getCaptureSession: vi.fn().mockResolvedValue(householdSession()),
		getHousehold: vi.fn().mockResolvedValue(householdResponse),
		correctCaptureField: vi.fn().mockResolvedValue(householdSession()),
		confirmCapture: vi.fn().mockResolvedValue(commit),
		cancelCapture: vi
			.fn()
			.mockResolvedValue(householdSession({ state: 'DISCARDED', discardReason: 'USER_CANCELLED' })),
		transcribeAudio: vi.fn(),
		...overrides,
	} as unknown as ApiClient;
}

describe('ProposalCard (AI Center household proposal)', () => {
	it('shows location names, reads the card aloud and reuses callback state', async () => {
		const onReadAloud = vi.fn();
		const { findByText, findByRole, queryByRole, rerender } = render(ProposalCard, {
			props: {
				captureSessionId: 'sess-hh',
				client: fakeClient(),
				onReadAloud,
			},
		});

		expect(await findByText('Chưa lưu')).toBeTruthy();
		expect(await findByText(pair('Tỉnh/thành: Hà Nội'))).toBeTruthy();
		expect(await findByText(pair('Xã/phường: Ba Đình'))).toBeTruthy();
		expect(await findByText(pair('Họ và tên: Nguyễn Thị Lan'))).toBeTruthy();

		const button = await findByRole('button', { name: 'Nghe đọc thẻ xác nhận' });
		expect(button.getAttribute('aria-pressed')).toBe('false');
		await fireEvent.click(button);
		expect(onReadAloud).toHaveBeenCalledOnce();
		const speech = String(onReadAloud.mock.calls[0]?.[0] ?? '');
		expect(speech).toContain('Đề xuất từ trợ lý');
		expect(speech).toContain('Hồ sơ hộ');
		expect(speech).toContain('Họ và tên: Nguyễn Thị Lan');
		expect(speech).toContain('Mục tiêu: Bán ra thị trường');

		await rerender({
			captureSessionId: 'sess-hh',
			client: fakeClient(),
			onReadAloud,
			readAloudSupported: false,
		});
		expect(queryByRole('button', { name: 'Nghe đọc thẻ xác nhận' })).toBeNull();
	});

	it('confirms the draft through the API and notifies the caller', async () => {
		const confirmCapture = vi.fn().mockResolvedValue(commit);
		const onConfirmed = vi.fn();
		const { findByText, findByRole } = render(ProposalCard, {
			props: {
				captureSessionId: 'sess-hh',
				client: fakeClient({ confirmCapture }),
				onConfirmed,
			},
		});
		await findByText('Chưa lưu');

		await fireEvent.click(await findByRole('button', { name: 'Đúng, lưu' }));

		expect(confirmCapture).toHaveBeenCalledOnce();
		expect(confirmCapture.mock.calls[0]?.[0]).toBe('sess-hh');
		expect(confirmCapture.mock.calls[0]?.[1]).toMatchObject({ draftVersion: 2 });
		expect(await findByText('Đã lưu')).toBeTruthy();
		expect(await findByText(/về Trang chủ xem trang trại hoặc hỏi AI tiếp/)).toBeTruthy();
		expect(await findByRole('button', { name: 'Về Trang chủ' })).toBeTruthy();
		expect(await findByRole('button', { name: 'Hỏi AI tiếp' })).toBeTruthy();
		expect(onConfirmed).toHaveBeenCalledOnce();
	});

	it('cancels the draft through the API', async () => {
		const cancelCapture = vi
			.fn()
			.mockResolvedValue(householdSession({ state: 'DISCARDED', discardReason: 'USER_CANCELLED' }));
		const { findByText, findByRole } = render(ProposalCard, {
			props: {
				captureSessionId: 'sess-hh',
				client: fakeClient({ cancelCapture }),
			},
		});
		await findByText('Chưa lưu');

		await fireEvent.click(await findByRole('button', { name: 'Hủy' }));

		expect(cancelCapture).toHaveBeenCalledWith('sess-hh');
		expect(await findByText('Đã hủy')).toBeTruthy();
	});

	it('edits one field and keeps the updated value on the card', async () => {
		const original = householdSession();
		const updated = householdSession({
			draftVersion: 3,
			assistantQuestion: 'Bạn xác nhận lưu: Cập nhật hồ sơ hộ.',
			drafts: [
				{
					...(original.drafts[0] as (typeof original.drafts)[number]),
					payload: {
						...((original.drafts[0] as (typeof original.drafts)[number]).payload ?? {}),
						displayName: 'Nguyễn Thị Hoa',
					},
				},
			],
		});
		const correctCaptureField = vi.fn().mockResolvedValue(updated);
		const onAnnounce = vi.fn();
		const { findByText, findByRole, getByRole } = render(ProposalCard, {
			props: {
				captureSessionId: 'sess-hh',
				client: fakeClient({ correctCaptureField }),
				onReadAloud: vi.fn(),
				onAnnounce,
			},
		});
		await findByText('Chưa lưu');

		await fireEvent.click(await findByRole('button', { name: 'Sửa' }));
		await fireEvent.click(await findByRole('button', { name: /Họ và tên/ }));
		const input = getByRole('textbox', { name: 'Hoặc nhập khác' });
		await fireEvent.input(input, { target: { value: 'Nguyễn Thị Hoa' } });
		await fireEvent.click(getByRole('button', { name: 'Xong' }));

		expect(correctCaptureField).toHaveBeenCalledWith('sess-hh', {
			draftId: 'draft-hh',
			path: 'displayName',
			value: 'Nguyễn Thị Hoa',
			source: 'user_text',
		});
		expect(await findByText(pair('Họ và tên: Nguyễn Thị Hoa'))).toBeTruthy();
		expect(onAnnounce).toHaveBeenCalledOnce();
		expect(onAnnounce.mock.calls[0]?.[0]).toContain('bạn bấm Đúng, lưu');
	});

	it('adds a deferred optional household field via chip instead of a text form', async () => {
		const pending = householdSession({
			drafts: [
				{
					draftId: 'draft-hh',
					operation: 'UPDATE',
					entityType: 'HOUSEHOLD_PROFILE',
					payload: {
						intent: 'onboarding_conversation',
						provinceCode: '01',
						communeCode: '00004',
					},
					fieldProvenance: [
						{ path: 'goals', value: null, source: 'user_skip', status: 'deferred' },
					],
					missingRequired: [],
					missingRecommended: [],
					warnings: [],
					status: 'AWAITING_CONFIRM',
				},
			],
		});
		const updated = householdSession({
			draftVersion: 3,
			drafts: [
				{
					draftId: 'draft-hh',
					operation: 'UPDATE',
					entityType: 'HOUSEHOLD_PROFILE',
					payload: {
						intent: 'onboarding_conversation',
						provinceCode: '01',
						communeCode: '00004',
						goals: ['market_sale'],
					},
					fieldProvenance: [
						{ path: 'goals', value: ['market_sale'], source: 'user_chip', status: 'confirmed' },
					],
					missingRequired: [],
					missingRecommended: [],
					warnings: [],
					status: 'AWAITING_CONFIRM',
				},
			],
		});
		const correctCaptureField = vi.fn().mockResolvedValue(updated);
		const { findByText, findByRole, getByRole } = render(ProposalCard, {
			props: {
				captureSessionId: 'sess-hh',
				client: fakeClient({
					getCaptureSession: vi.fn().mockResolvedValue(pending),
					correctCaptureField,
				}),
			},
		});
		expect(await findByText(pair('Mục tiêu: ?'))).toBeTruthy();

		await fireEvent.click(await findByRole('button', { name: 'Sửa' }));
		await fireEvent.click(await findByRole('button', { name: /Mục tiêu/ }));
		await fireEvent.click(await findByRole('button', { name: 'Bán ra thị trường' }));
		await fireEvent.click(getByRole('button', { name: 'Xong' }));

		expect(correctCaptureField).toHaveBeenCalledWith('sess-hh', {
			draftId: 'draft-hh',
			path: 'goals',
			value: ['market_sale'],
			source: 'user_chip',
		});
		expect(await findByText(pair('Mục tiêu: Bán ra thị trường'))).toBeTruthy();
	});

	it('shows per-field 422 errors and keeps the edited draft intact', async () => {
		const getCaptureSession = vi.fn().mockResolvedValue(householdSession());
		const confirmCapture = vi.fn().mockRejectedValue(
			new ApiError('VALIDATION_FAILED', 'Dữ liệu gửi lên chưa hợp lệ.', 422, {
				slotErrors: [
					{ slot_code: 'goals', path: 'bundle[0].payload.goals', message: 'Mục tiêu không hợp lệ' },
					{
						slot_code: 'sensitiveGroups',
						path: 'bundle[0].payload.sensitiveGroups',
						message: 'Nhóm cần chú ý không hợp lệ',
					},
				],
			}),
		);
		const { findByText, findByRole } = render(ProposalCard, {
			props: {
				captureSessionId: 'sess-hh',
				client: fakeClient({ getCaptureSession, confirmCapture }),
			},
		});
		await findByText('Chưa lưu');

		await fireEvent.click(await findByRole('button', { name: 'Đúng, lưu' }));

		expect(await findByText('Mục tiêu: Mục tiêu không hợp lệ')).toBeTruthy();
		expect(await findByText('Nhóm cần chú ý: Nhóm cần chú ý không hợp lệ')).toBeTruthy();
		expect(await findByText(pair('Họ và tên: Nguyễn Thị Lan'))).toBeTruthy();
		expect(await findByText('Chưa lưu')).toBeTruthy();
		expect(getCaptureSession).toHaveBeenCalledTimes(1);
	});

	it('handles 409 stale confirm by refreshing the latest draft before saving', async () => {
		const original = householdSession();
		const reloaded = householdSession({
			draftVersion: 3,
			drafts: [
				{
					...(original.drafts[0] as (typeof original.drafts)[number]),
					payload: {
						...((original.drafts[0] as (typeof original.drafts)[number]).payload ?? {}),
						goals: ['family_food'],
					},
				},
			],
		});
		const getCaptureSession = vi.fn().mockResolvedValueOnce(original).mockResolvedValue(reloaded);
		const confirmCapture = vi
			.fn()
			.mockRejectedValueOnce(new ApiError('DRAFT_VERSION_CONFLICT', 'Bản nháp đã thay đổi.', 409))
			.mockResolvedValueOnce(commit);
		const { findByText, findByRole } = render(ProposalCard, {
			props: {
				captureSessionId: 'sess-hh',
				client: fakeClient({ getCaptureSession, confirmCapture }),
			},
		});
		await findByText('Chưa lưu');

		await fireEvent.click(await findByRole('button', { name: 'Đúng, lưu' }));
		expect(await findByText('Bản nháp đã thay đổi ở nơi khác')).toBeTruthy();
		const disabledConfirm = await findByRole('button', { name: 'Đúng, lưu' });
		expect(disabledConfirm.hasAttribute('disabled')).toBe(true);

		await fireEvent.click(await findByRole('button', { name: 'Xem bản mới nhất' }));
		expect(await findByText(pair('Mục tiêu: Tự cung tự cấp'))).toBeTruthy();
		expect(getCaptureSession).toHaveBeenCalledTimes(2);

		await fireEvent.click(await findByRole('button', { name: 'Đúng, lưu' }));
		expect(await findByText('Đã lưu')).toBeTruthy();
		expect(confirmCapture).toHaveBeenCalledTimes(2);
		const firstBody = confirmCapture.mock.calls[0]?.[1] as { idempotencyKey: string };
		const secondBody = confirmCapture.mock.calls[1]?.[1] as {
			draftVersion: number;
			idempotencyKey: string;
		};
		expect(secondBody.draftVersion).toBe(3);
		expect(secondBody.idempotencyKey).not.toBe(firstBody.idempotencyKey);
	});

	it('shows all seven garden checklist items grouped by state', async () => {
		const session = householdSession({
			gardenChecklist: [
				{ field: 'location', label: 'Vị trí', state: 'COMPLETED', required: true },
				{ field: 'areaM2', label: 'Diện tích', state: 'COMPLETED', required: false },
				{ field: 'crops', label: 'Cây trồng', state: 'MISSING', required: false },
				{ field: 'soilType', label: 'Đất hiện tại', state: 'MISSING', required: false },
				{
					field: 'baselineInputNote',
					label: 'Phân hoặc thuốc đã dùng',
					state: 'DEFERRED',
					required: false,
				},
				{ field: 'purpose', label: 'Mục đích', state: 'MISSING', required: false },
				{ field: 'plannedStart', label: 'Ngày dự kiến trồng', state: 'DEFERRED', required: false },
			],
		});
		const { findByText } = render(ProposalCard, {
			props: {
				captureSessionId: 'sess-hh',
				client: fakeClient({ getCaptureSession: vi.fn().mockResolvedValue(session) }),
			},
		});
		const title = await findByText('Hồ sơ vườn');
		const section = title.closest('section');
		const text = (section?.textContent ?? '').replace(/\s+/g, ' ');
		for (const pair of [
			'Vị trí: Đã có',
			'Diện tích: Đã có',
			'Cây trồng: Còn thiếu',
			'Đất hiện tại: Còn thiếu',
			'Mục đích: Còn thiếu',
			'Phân hoặc thuốc đã dùng: Để sau',
			'Ngày dự kiến trồng: Để sau',
		]) {
			expect(text).toContain(pair);
		}
	});

	it('shows the draft as saved once it was confirmed by voice', async () => {
		const getCaptureSession = vi
			.fn()
			.mockResolvedValueOnce(householdSession())
			.mockResolvedValue(householdSession({ state: 'DONE' }));
		const onConfirmed = vi.fn();
		const onAnnounce = vi.fn();
		const props = {
			captureSessionId: 'sess-hh',
			client: fakeClient({ getCaptureSession }),
			onConfirmed,
			onAnnounce,
		};
		const { findByText, queryByRole, rerender } = render(ProposalCard, { props });
		expect(await findByText('Chưa lưu')).toBeTruthy();

		await rerender({ ...props, revision: 'answer-1' });
		expect(await findByText('Đã lưu')).toBeTruthy();
		expect(queryByRole('button', { name: 'Đúng, lưu' })).toBeNull();
		expect(onConfirmed).toHaveBeenCalledOnce();
		// The spoken answer already said so.
		expect(onAnnounce).not.toHaveBeenCalled();
	});
});
