import { QueryClient } from '@tanstack/svelte-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authState } from '#lib/features/auth';
import type * as KernelApi from '#lib/kernel/api';
import type { DiagnosisCaseResponse, MediaAssetResponse } from '#lib/kernel/api';
import { appOutbox } from '#lib/offline';
import { page } from '$app/state';
import DiagnosisScreenHarness from './DiagnosisScreenHarness.svelte';

const mediaMock = vi.hoisted(() => ({
	pickImageFile: vi.fn(),
	captureFrameFromStream: vi.fn(),
	previewUrlForBlob: vi.fn(() => 'blob:preview'),
	revokePreviewUrl: vi.fn(),
}));

vi.mock('../media', () => mediaMock);

const apiMock = vi.hoisted(() => ({
	uploadMediaAsset: vi.fn(),
	createDiagnosisCase: vi.fn(),
	listDiagnosisCases: vi.fn(),
	getDiagnosisCase: vi.fn(),
	submitDiagnosisFeedback: vi.fn(),
	selectDiagnosisCandidate: vi.fn(),
	getFarmProfile: vi.fn(),
}));

vi.mock('#lib/kernel/api', async (importOriginal) => {
	const actual = await importOriginal<typeof KernelApi>();
	return { ...actual, api: apiMock };
});

const householdId = 'hh-test';

const mediaAsset: MediaAssetResponse = {
	mediaId: 'media-1',
	purpose: 'DIAGNOSIS_PHOTO',
	mime: 'image/jpeg',
	sizeBytes: 42_000,
	checksum: 'a'.repeat(64),
	originalName: 'leaf.jpg',
	status: 'READY',
	ttlAt: null,
	createdAt: '2026-12-17T03:00:00.000Z',
};

function makeCase(overrides: Partial<DiagnosisCaseResponse> = {}): DiagnosisCaseResponse {
	return {
		caseId: 'case-1',
		status: 'COMPLETED',
		subjectDomain: 'CROP',
		unitId: null,
		siteId: null,
		speciesId: null,
		originConversationId: null,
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
		modelVersion: 'vision-e2e',
		kbVersion: 'profile-1@2',
		policyVersion: 'confidence.mvp1.1',
		errorCode: null,
		createdAt: '2026-12-17T03:00:00.000Z',
		completedAt: '2026-12-17T03:00:05.000Z',
		...overrides,
	};
}

function createTestClient(): QueryClient {
	return new QueryClient({
		defaultOptions: {
			queries: { retry: false, gcTime: 0 },
			mutations: { retry: false },
		},
	});
}

async function chooseGalleryImage(filename = 'leaf.jpg'): Promise<File> {
	const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], filename, {
		type: 'image/jpeg',
	});
	mediaMock.pickImageFile.mockResolvedValueOnce(file);
	await fireEvent.click(screen.getByRole('button', { name: 'Chọn ảnh từ thư viện' }));
	await waitFor(() => expect(screen.getByRole('button', { name: 'Dùng ảnh này' })).toBeTruthy());
	return file;
}

describe('DiagnosisScreen real backend flow', () => {
	beforeEach(() => {
		vi.resetAllMocks();
		page.url = new URL('http://localhost/diagnosis');
		page.state = {};
		mediaMock.previewUrlForBlob.mockReturnValue('blob:preview');
		apiMock.listDiagnosisCases.mockResolvedValue([]);
		apiMock.getFarmProfile.mockResolvedValue({ sites: [] });
		authState.session = {
			account: {
				accountId: 'acc-test',
				loginIdentifier: 'test@nomogreen.local',
				role: 'FARMER',
				status: 'ACTIVE',
			},
			household: {
				householdId,
				displayName: 'Hộ Test',
				provinceCode: '01',
				communeCode: '00001',
				textScale: 'normal',
				voiceEnabled: true,
				notifyWeather: true,
				notifyDiagnosis: true,
				notifyCapture: true,
				reminderEnabled: true,
				quietHoursStart: null,
				quietHoursEnd: null,
				goals: [],
				sensitiveGroups: [],
			},
		};
	});

	it('uploads the real photo via media-assets before creating the case and shows uploading state', async () => {
		const uploadGate = Promise.withResolvers<MediaAssetResponse>();
		apiMock.uploadMediaAsset.mockReturnValue(uploadGate.promise);
		apiMock.createDiagnosisCase.mockResolvedValue(makeCase());
		const view = render(DiagnosisScreenHarness, {
			props: { client: createTestClient() },
		});

		const file = await chooseGalleryImage();
		await fireEvent.click(view.getByRole('button', { name: 'Dùng ảnh này' }));
		await waitFor(() => expect(apiMock.uploadMediaAsset).toHaveBeenCalledOnce());
		expect(apiMock.uploadMediaAsset).toHaveBeenCalledWith(file, 'leaf.jpg', 'DIAGNOSIS_PHOTO');
		expect(await view.findByText('Đang tải ảnh lên máy chủ…')).toBeTruthy();
		expect(apiMock.createDiagnosisCase).not.toHaveBeenCalled();

		uploadGate.resolve(mediaAsset);
		await waitFor(() =>
			expect(apiMock.createDiagnosisCase).toHaveBeenCalledWith({
				mediaIds: ['media-1'],
				idempotencyKey: expect.stringMatching(/^key-photo-/),
			}),
		);
		expect((await view.findAllByText('Sâu tơ')).length).toBeGreaterThan(0);
	});

	it('polls GET /diagnosis/cases/:id until COMPLETED and renders candidates, confidence, source, versions and disclaimer', async () => {
		apiMock.uploadMediaAsset.mockResolvedValue(mediaAsset);
		const analyzing = makeCase({ status: 'ANALYZING', candidates: [], completedAt: null });
		apiMock.createDiagnosisCase.mockResolvedValue(analyzing);
		let pollCalls = 0;
		apiMock.getDiagnosisCase.mockImplementation(async () => {
			pollCalls += 1;
			return pollCalls >= 2 ? makeCase() : analyzing;
		});
		const view = render(DiagnosisScreenHarness, {
			props: { client: createTestClient(), pollIntervalMs: 40 },
		});

		await chooseGalleryImage();
		await fireEvent.click(view.getByRole('button', { name: 'Dùng ảnh này' }));

		expect(
			await view.findByText('Đang phân tích ảnh trên máy chủ. Bạn chờ trong giây lát…'),
		).toBeTruthy();
		expect(await view.findByText('Tin cậy 86%')).toBeTruthy();
		expect((await view.findAllByText('Sâu tơ')).length).toBeGreaterThan(0);
		expect((await view.findAllByText('Đốm vòng')).length).toBeGreaterThan(0);
		expect(
			await view.findByText('Nguồn: hồ sơ profile-1 · phiên bản 2 · nguồn profile-1'),
		).toBeTruthy();
		expect(
			await view.findByText(
				'Mô hình vision-e2e · Tri thức profile-1@2 · Chính sách confidence.mvp1.1',
			),
		).toBeTruthy();
		expect(
			await view.findByText('Kết quả từ AI mang tính tham khảo. Đọc kỹ nhãn thuốc trước khi dùng.'),
		).toBeTruthy();
		expect(apiMock.getDiagnosisCase).toHaveBeenCalledWith('case-1');
		expect(apiMock.getDiagnosisCase.mock.calls.length).toBeGreaterThanOrEqual(2);
	});

	it('shows ErrorState with retry when polling fails mid-case (stale ANALYZING data) and recovers to COMPLETED', async () => {
		apiMock.uploadMediaAsset.mockResolvedValue(mediaAsset);
		const analyzing = makeCase({ status: 'ANALYZING', candidates: [], completedAt: null });
		apiMock.createDiagnosisCase.mockResolvedValue(analyzing);
		let allowResult = false;
		apiMock.getDiagnosisCase.mockImplementation(async () => {
			if (!allowResult) throw new Error('Mất kết nối phân tích');
			return makeCase();
		});
		const view = render(DiagnosisScreenHarness, {
			props: { client: createTestClient(), pollIntervalMs: 40 },
		});

		await chooseGalleryImage();
		await fireEvent.click(view.getByRole('button', { name: 'Dùng ảnh này' }));

		expect(await view.findByText('Không tải được kết quả chẩn đoán')).toBeTruthy();
		expect(await view.findByText('Mất kết nối phân tích')).toBeTruthy();
		expect(view.queryByText('Đang phân tích ảnh trên máy chủ. Bạn chờ trong giây lát…')).toBeNull();

		allowResult = true;
		await fireEvent.click(view.getByRole('button', { name: 'Thử lại' }));
		expect((await view.findAllByText('Sâu tơ')).length).toBeGreaterThan(0);
		expect(await view.findByText('Tin cậy 86%')).toBeTruthy();
	});

	it('clears the previous photo preview before opening a history case for analysis', async () => {
		apiMock.uploadMediaAsset.mockResolvedValue(mediaAsset);
		apiMock.createDiagnosisCase.mockResolvedValue(makeCase());
		const analyzingHistoryCase = makeCase({
			caseId: 'case-2',
			status: 'ANALYZING',
			candidates: [],
			completedAt: null,
		});
		apiMock.listDiagnosisCases.mockResolvedValue([analyzingHistoryCase]);
		apiMock.getDiagnosisCase.mockResolvedValue(analyzingHistoryCase);
		const view = render(DiagnosisScreenHarness, {
			props: { client: createTestClient() },
		});

		await chooseGalleryImage();
		await fireEvent.click(view.getByRole('button', { name: 'Dùng ảnh này' }));
		await view.findByRole('heading', { name: 'Nguồn kết quả' });

		await fireEvent.click(view.getByRole('tab', { name: 'Lịch sử' }));
		await fireEvent.click(await view.findByRole('button', { name: /AI đang phân tích ảnh/ }));
		await waitFor(() => expect(apiMock.getDiagnosisCase).toHaveBeenCalledWith('case-2'));
		expect(
			await view.findByText('Đang phân tích ảnh trên máy chủ. Bạn chờ trong giây lát…'),
		).toBeTruthy();
		expect(view.queryByRole('img', { name: 'Ảnh cây vừa chụp để chẩn đoán' })).toBeNull();
	});

	it('shows NEEDS_RETAKE guidance and the retake CTA returns to the camera screen', async () => {
		apiMock.uploadMediaAsset.mockResolvedValue(mediaAsset);
		apiMock.createDiagnosisCase.mockResolvedValue(
			makeCase({
				status: 'NEEDS_RETAKE',
				candidates: [],
				quality: {
					score: 0.2,
					acceptable: false,
					flags: ['TOO_SMALL'],
					retakeGuidance: 'Ảnh quá nhỏ hoặc mờ. Hãy chụp lại gần cây, đủ sáng và giữ máy ổn định.',
				},
			}),
		);
		const view = render(DiagnosisScreenHarness, {
			props: { client: createTestClient() },
		});

		await chooseGalleryImage('blurry.jpg');
		await fireEvent.click(view.getByRole('button', { name: 'Dùng ảnh này' }));

		expect(await view.findByRole('heading', { name: 'Cần chụp lại ảnh' })).toBeTruthy();
		expect(
			await view.findByText(
				'Ảnh quá nhỏ hoặc mờ. Hãy chụp lại gần cây, đủ sáng và giữ máy ổn định.',
			),
		).toBeTruthy();
		expect(await view.findByText('Ảnh quá nhỏ hoặc mờ')).toBeTruthy();

		await fireEvent.click(view.getByRole('button', { name: 'Chụp lại ảnh' }));
		expect(await view.findByRole('heading', { name: 'Chụp ảnh cây trồng' })).toBeTruthy();
	});

	it('submits HELPFUL feedback with actualResult/note and shows error then success states', async () => {
		apiMock.uploadMediaAsset.mockResolvedValue(mediaAsset);
		apiMock.createDiagnosisCase.mockResolvedValue(makeCase());
		apiMock.submitDiagnosisFeedback
			.mockRejectedValueOnce(new Error('Mất kết nối phản hồi'))
			.mockResolvedValueOnce({
				id: 'feedback-1',
				caseId: 'case-1',
				householdId,
				rating: 'HELPFUL',
				actualResult: 'Sâu tơ',
				note: 'Lá thủng nhiều',
				createdAt: '2026-12-17T03:05:00.000Z',
			});
		const view = render(DiagnosisScreenHarness, {
			props: { client: createTestClient() },
		});

		await chooseGalleryImage();
		await fireEvent.click(view.getByRole('button', { name: 'Dùng ảnh này' }));
		await view.findByRole('heading', { name: 'Nguồn kết quả' });

		await fireEvent.click(view.getByRole('button', { name: 'Hữu ích' }));
		await fireEvent.input(view.getByLabelText('Tên bệnh/sâu thực tế (nếu biết)'), {
			target: { value: 'Sâu tơ' },
		});
		await fireEvent.input(view.getByLabelText('Ghi chú thêm'), {
			target: { value: 'Lá thủng nhiều' },
		});
		await fireEvent.click(view.getByRole('button', { name: 'Gửi phản hồi' }));

		await waitFor(() =>
			expect(apiMock.submitDiagnosisFeedback).toHaveBeenCalledWith('case-1', {
				rating: 'HELPFUL',
				actualResult: 'Sâu tơ',
				note: 'Lá thủng nhiều',
			}),
		);
		expect(await view.findByText('Chưa gửi được phản hồi')).toBeTruthy();
		expect(await view.findByText('Mất kết nối phản hồi')).toBeTruthy();

		await fireEvent.click(view.getByRole('button', { name: 'Gửi phản hồi' }));
		expect(await view.findByText('Đã gửi phản hồi')).toBeTruthy();
		expect(apiMock.submitDiagnosisFeedback).toHaveBeenCalledTimes(2);
	});

	it('submits selected unit/species/domain context and idempotency key for a single farm unit', async () => {
		apiMock.getFarmProfile.mockResolvedValue({
			sites: [
				{
					id: 'site-1',
					name: 'Chuồng A',
					units: [
						{
							id: 'unit-1',
							speciesId: 'LIVESTOCK_CHICKEN',
							speciesLabel: 'Gà',
							domain: 'LIVESTOCK',
						},
					],
				},
			],
		});
		apiMock.uploadMediaAsset.mockResolvedValue(mediaAsset);
		apiMock.createDiagnosisCase.mockResolvedValue(
			makeCase({ subjectDomain: 'LIVESTOCK', unitId: 'unit-1', speciesId: 'LIVESTOCK_CHICKEN' }),
		);
		const view = render(DiagnosisScreenHarness, {
			props: { client: createTestClient() },
		});

		await chooseGalleryImage();
		await view.findByText('Gắn với đơn vị sản xuất (tuỳ chọn)');
		await fireEvent.click(view.getByRole('button', { name: 'Dùng ảnh này' }));

		await waitFor(() =>
			expect(apiMock.createDiagnosisCase).toHaveBeenCalledWith({
				mediaIds: ['media-1'],
				idempotencyKey: expect.stringMatching(/^key-photo-/),
				unitId: 'unit-1',
				speciesId: 'LIVESTOCK_CHICKEN',
				domain: 'LIVESTOCK',
			}),
		);
		expect(
			(await view.findByRole('link', { name: 'Xem trong Hồ sơ sản xuất' })).getAttribute('href'),
		).toBe('/farm');
	});

	it('persists candidate selection with real API and reflects PATCH errors', async () => {
		apiMock.uploadMediaAsset.mockResolvedValue(mediaAsset);
		apiMock.createDiagnosisCase.mockResolvedValue(makeCase());
		apiMock.selectDiagnosisCandidate
			.mockRejectedValueOnce(new Error('Không lưu được lựa chọn'))
			.mockResolvedValueOnce(makeCase({ selectedCandidateId: 'cand-2' }));
		const view = render(DiagnosisScreenHarness, {
			props: { client: createTestClient() },
		});

		await chooseGalleryImage();
		await fireEvent.click(view.getByRole('button', { name: 'Dùng ảnh này' }));
		const title = await view.findByRole('heading', { name: 'Chọn kết quả đúng' });
		expect(title).toBeTruthy();
		const option = view.getByRole('button', { name: /Đốm vòng/ });
		await fireEvent.click(option);
		await waitFor(() =>
			expect(apiMock.selectDiagnosisCandidate).toHaveBeenCalledWith('case-1', 'cand-2'),
		);
		expect(await view.findByText('Không lưu được lựa chọn')).toBeTruthy();
		await fireEvent.click(view.getByRole('button', { name: /Đốm vòng/ }));
		await waitFor(() =>
			expect(view.getByRole('button', { name: /Đốm vòng/ }).getAttribute('aria-pressed')).toBe(
				'true',
			),
		);
	});

	it('shows upload/create API errors with retry and reuses the uploaded media', async () => {
		apiMock.uploadMediaAsset
			.mockRejectedValueOnce(new Error('Mất kết nối máy chủ'))
			.mockResolvedValueOnce(mediaAsset);
		apiMock.createDiagnosisCase
			.mockRejectedValueOnce(new Error('Không tạo được ca'))
			.mockResolvedValueOnce(makeCase());
		const view = render(DiagnosisScreenHarness, {
			props: { client: createTestClient() },
		});

		await chooseGalleryImage();
		await fireEvent.click(view.getByRole('button', { name: 'Dùng ảnh này' }));
		expect(await view.findByText('Chưa gửi được ảnh chẩn đoán')).toBeTruthy();
		expect(await view.findByText('Mất kết nối máy chủ')).toBeTruthy();

		await fireEvent.click(view.getByRole('button', { name: 'Thử lại' }));
		expect(await view.findByText('Không tạo được ca')).toBeTruthy();
		expect(apiMock.uploadMediaAsset).toHaveBeenCalledTimes(2);

		await fireEvent.click(view.getByRole('button', { name: 'Thử lại' }));
		expect((await view.findAllByText('Sâu tơ')).length).toBeGreaterThan(0);
		expect(apiMock.uploadMediaAsset).toHaveBeenCalledTimes(2);
		expect(apiMock.createDiagnosisCase).toHaveBeenCalledTimes(2);
	});

	it('renders history loading, backend cases, opens a case result and handles history errors with retry', async () => {
		const historyGate = Promise.withResolvers<DiagnosisCaseResponse[]>();
		apiMock.listDiagnosisCases.mockReturnValue(historyGate.promise);
		const view = render(DiagnosisScreenHarness, {
			props: { client: createTestClient() },
		});

		await fireEvent.click(view.getByRole('tab', { name: 'Lịch sử' }));
		expect(await view.findByText('Đang tải lịch sử chẩn đoán…')).toBeTruthy();

		const completed = makeCase();
		historyGate.resolve([
			completed,
			makeCase({
				caseId: 'case-2',
				status: 'NEEDS_RETAKE',
				candidates: [],
				createdAt: '2026-12-17T02:00:00.000Z',
			}),
		]);
		expect((await view.findAllByText('Sâu tơ')).length).toBeGreaterThan(0);
		expect(await view.findByText('Tin cậy 86%')).toBeTruthy();
		expect(await view.findByText('Cần chụp lại')).toBeTruthy();

		apiMock.getDiagnosisCase.mockResolvedValue(completed);
		await fireEvent.click(view.getByRole('button', { name: /Sâu tơ/ }));
		await waitFor(() => expect(apiMock.getDiagnosisCase).toHaveBeenCalledWith('case-1'));
		expect(await view.findByRole('heading', { name: 'Nguồn kết quả' })).toBeTruthy();
	});

	it('shows history API error with retry and then empty state', async () => {
		apiMock.listDiagnosisCases
			.mockRejectedValueOnce(new Error('Mất kết nối lịch sử'))
			.mockResolvedValueOnce([]);
		const view = render(DiagnosisScreenHarness, {
			props: { client: createTestClient() },
		});

		await fireEvent.click(view.getByRole('tab', { name: 'Lịch sử' }));
		expect(await view.findByText('Không tải được lịch sử chẩn đoán')).toBeTruthy();
		expect(await view.findByText('Mất kết nối lịch sử')).toBeTruthy();
		await fireEvent.click(view.getByRole('button', { name: 'Thử lại' }));
		expect(await view.findByText('Chưa có lượt chẩn đoán nào')).toBeTruthy();
	});

	it('double-tap offline queues one diagnosis photo and drains into one case', async () => {
		const onLineSpy = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
		await appOutbox.clear();
		try {
			apiMock.uploadMediaAsset.mockResolvedValue(mediaAsset);
			apiMock.createDiagnosisCase.mockResolvedValue(makeCase());
			apiMock.getDiagnosisCase.mockResolvedValue(makeCase());
			const view = render(DiagnosisScreenHarness, {
				props: { client: createTestClient(), pollIntervalMs: 40 },
			});

			await chooseGalleryImage();
			const button = view.getByRole('button', { name: 'Dùng ảnh này' });
			const firstClick = fireEvent.click(button);
			const secondClick = fireEvent.click(button);
			await Promise.all([firstClick, secondClick]);

			expect(await view.findByText('Chưa gửi ảnh — đang chờ mạng')).toBeTruthy();
			await waitFor(() => expect(appOutbox.list()).toHaveLength(1));
			expect(apiMock.uploadMediaAsset).not.toHaveBeenCalled();
			expect(apiMock.createDiagnosisCase).not.toHaveBeenCalled();

			onLineSpy.mockReturnValue(true);
			await appOutbox.drain();

			await waitFor(() => expect(apiMock.uploadMediaAsset).toHaveBeenCalledTimes(1));
			expect(apiMock.createDiagnosisCase).toHaveBeenCalledTimes(1);
			expect(appOutbox.list()).toHaveLength(0);
			expect((await view.findAllByText('Sâu tơ')).length).toBeGreaterThan(0);
		} finally {
			onLineSpy.mockRestore();
			await appOutbox.clear();
		}
	});

	it('restores a persisted diagnosis photo into queued state on mount and opens the case after drain', async () => {
		const onLineSpy = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
		await appOutbox.clear();
		try {
			apiMock.uploadMediaAsset.mockResolvedValue(mediaAsset);
			apiMock.createDiagnosisCase.mockResolvedValue(makeCase());
			apiMock.getDiagnosisCase.mockResolvedValue(makeCase());
			await appOutbox.enqueue({
				clientTurnId: 'photo-persisted',
				idempotencyKey: 'key-photo-persisted',
				modality: 'image',
				payload: {
					kind: 'diagnosis_photo',
					file: new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'leaf.jpg', {
						type: 'image/jpeg',
					}),
					filename: 'leaf.jpg',
					purpose: 'DIAGNOSIS_PHOTO',
				},
			});
			const view = render(DiagnosisScreenHarness, {
				props: { client: createTestClient(), pollIntervalMs: 40 },
			});

			expect(await view.findByText('Chưa gửi ảnh — đang chờ mạng')).toBeTruthy();
			expect(await view.findByText('1 mục')).toBeTruthy();

			onLineSpy.mockReturnValue(true);
			await appOutbox.drain();

			await waitFor(() => expect(apiMock.createDiagnosisCase).toHaveBeenCalledTimes(1));
			expect((await view.findAllByText('Sâu tơ')).length).toBeGreaterThan(0);
		} finally {
			onLineSpy.mockRestore();
			await appOutbox.clear();
		}
	});
});
