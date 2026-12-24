import { QueryClient } from '@tanstack/svelte-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authState } from '#lib/features/auth';
import type * as KernelApi from '#lib/kernel/api';
import {
	ApiError,
	type DiagnosisCaseResponse,
	type FarmProfileResponse,
	type MediaAssetResponse,
} from '#lib/kernel/api';
import { appOutbox } from '#lib/offline';
import { page } from '$app/state';
import type * as MediaModule from '../media';
import DiagnosisScreenHarness from './DiagnosisScreenHarness.svelte';

const mediaMock = vi.hoisted(() => ({
	pickImageFile: vi.fn(),
	captureFrameFromStream: vi.fn(),
	previewUrlForBlob: vi.fn(() => 'blob:preview'),
	revokePreviewUrl: vi.fn(),
	validateDiagnosisImage: vi.fn(),
}));

vi.mock('../media', async (importOriginal) => {
	const actual = await importOriginal<typeof MediaModule>();
	return { ...actual, ...mediaMock };
});

const apiMock = vi.hoisted(() => ({
	uploadMediaAsset: vi.fn(),
	createDiagnosisCase: vi.fn(),
	listDiagnosisCases: vi.fn(),
	getDiagnosisCase: vi.fn(),
	selectDiagnosisCandidate: vi.fn(),
	submitDiagnosisFeedback: vi.fn(),
	getFarmProfile: vi.fn(),
}));

vi.mock('#lib/kernel/api', async (importOriginal) => {
	const actual = await importOriginal<typeof KernelApi>();
	return { ...actual, api: apiMock };
});

const householdId = 'hh-test';

const emptyProfile: FarmProfileResponse = {
	farm: null,
	sites: [],
	care: [],
	plan: { available: true, items: [], activePlan: null, tasks: [] },
	safety: { available: true, profile: null, items: [], windows: [], latestCheck: null },
	health: {
		available: true,
		summary: {
			totalCases: 0,
			recentCaseCount: 0,
			latestCaseId: null,
			latestStatus: null,
			latestAt: null,
			statusCounts: {},
			riskLevel: 'NONE',
			warnings: [],
		},
		cases: [],
	},
};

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

function makeProfile(
	units: Array<{
		id: string;
		domain?: 'CROP' | 'LIVESTOCK' | 'AQUA';
		speciesId: string | null;
		speciesLabel: string;
	}>,
): FarmProfileResponse {
	return {
		...emptyProfile,
		sites: [
			{
				id: 'site-1',
				farmId: 'farm-1',
				type: 'LUONG',
				name: 'Luống 1',
				areaM2: null,
				areaPrecision: 'exact',
				status: 'ACTIVE',
				createdAt: '2026-12-17T03:00:00.000Z',
				updatedAt: '2026-12-17T03:00:00.000Z',
				units: units.map((unit) => ({
					id: unit.id,
					siteId: 'site-1',
					domain: unit.domain ?? 'CROP',
					speciesId: unit.speciesId,
					speciesLabel: unit.speciesLabel,
					catalogStatus: unit.speciesId ? 'VERIFIED' : 'UNVERIFIED',
					variety: null,
					purpose: null,
					startDate: '2026-12-01T00:00:00.000Z',
					plantingMethod: null,
					areaM2: null,
					plantCount: null,
					status: 'ACTIVE',
					createdAt: '2026-12-17T03:00:00.000Z',
					updatedAt: '2026-12-17T03:00:00.000Z',
				})),
			},
		],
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
		mediaMock.previewUrlForBlob.mockReturnValue('blob:preview');
		mediaMock.validateDiagnosisImage.mockResolvedValue(null);
		apiMock.listDiagnosisCases.mockResolvedValue([]);
		apiMock.getFarmProfile.mockResolvedValue(emptyProfile);
		(page as unknown as { url: URL }).url = new URL('http://localhost/diagnosis');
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
				communeCode: '00004',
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
		expect(await view.findByText('Đốm vòng')).toBeTruthy();
		expect(await view.findByText('Nguồn: hồ sơ đã duyệt · phiên bản 2')).toBeTruthy();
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

		await fireEvent.click(view.getByRole('button', { name: 'Chụp lại ảnh' }));
		expect(await view.findByRole('heading', { name: 'Chụp ảnh cây trồng' })).toBeTruthy();
	});

	it('renders an unreviewed web suggestion with disclaimer and source link', async () => {
		apiMock.uploadMediaAsset.mockResolvedValue(mediaAsset);
		apiMock.createDiagnosisCase.mockResolvedValue(
			makeCase({
				status: 'NEEDS_RETAKE',
				candidates: [],
				quality: {
					acceptable: true,
					flags: [],
					issue: 'OUT_OF_CATALOG',
					retakeGuidance: 'Bạn không cần chụp lại.',
					webSuggestion: {
						text: 'Có thể là cây cà chua. Chưa thấy dấu hiệu bệnh rõ trong ảnh.',
						citations: [{ title: 'Nguồn cà chua', url: 'https://example.com/ca-chua' }],
					},
				},
			}),
		);
		const view = render(DiagnosisScreenHarness, {
			props: { client: createTestClient() },
		});
		await chooseGalleryImage('leaf.jpg');
		await fireEvent.click(view.getByRole('button', { name: 'Dùng ảnh này' }));

		expect(await view.findByRole('heading', { name: 'Gợi ý từ trên mạng' })).toBeTruthy();
		expect(
			view.getByText('Có thể là cây cà chua. Chưa thấy dấu hiệu bệnh rõ trong ảnh.'),
		).toBeTruthy();
		expect(view.getByText('Thông tin tra cứu trên mạng, chưa được kiểm duyệt.')).toBeTruthy();
		expect(
			view.getByText('Bạn nên hỏi cán bộ khuyến nông hoặc thú y trước khi xử lý.'),
		).toBeTruthy();
		const link = view.getByRole('link', { name: /Nguồn cà chua/ });
		expect(link.getAttribute('href')).toBe('https://example.com/ca-chua');
	});

	it('explains a clear photo outside the catalog instead of asking for a retake', async () => {
		apiMock.uploadMediaAsset.mockResolvedValue(mediaAsset);
		apiMock.createDiagnosisCase.mockResolvedValue(
			makeCase({
				status: 'NEEDS_RETAKE',
				candidates: [],
				quality: {
					acceptable: true,
					flags: [],
					issue: 'OUT_OF_CATALOG',
					retakeGuidance: 'Bạn không cần chụp lại.',
					observation: { seen: 'Lá cháy mép nâu.', possibleCauses: ['Thiếu nước'] },
				},
			}),
		);
		const view = render(DiagnosisScreenHarness, {
			props: { client: createTestClient() },
		});
		await chooseGalleryImage('leaf.jpg');
		await fireEvent.click(view.getByRole('button', { name: 'Dùng ảnh này' }));

		expect(await view.findByRole('heading', { name: 'Chưa rõ bệnh' })).toBeTruthy();
		expect(view.getByText('Lá cháy mép nâu.')).toBeTruthy();
		expect(view.getByText('Thiếu nước')).toBeTruthy();
		expect(view.getByText('AI nhận xét, chỉ để tham khảo')).toBeTruthy();
		expect(view.queryByRole('button', { name: 'Chụp lại ảnh' })).toBeNull();
		expect(view.getByRole('button', { name: 'Chụp ảnh khác' })).toBeTruthy();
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
		expect(await view.findByText('Chưa nhận diện được')).toBeTruthy();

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

	it('prefills unit/species from query and forwards unit, species, originConversationId and stable key', async () => {
		(page as unknown as { url: URL }).url = new URL(
			'http://localhost/diagnosis?unitId=unit-1&speciesId=CROP_CABBAGE_SWEET&originConversationId=conv-1&field=crop',
		);
		apiMock.getFarmProfile.mockResolvedValue(
			makeProfile([
				{ id: 'unit-1', speciesId: 'CROP_CABBAGE_SWEET', speciesLabel: 'Cải ngọt' },
				{ id: 'unit-2', speciesId: 'CROP_TOMATO', speciesLabel: 'Cà chua' },
			]),
		);
		apiMock.uploadMediaAsset.mockResolvedValue(mediaAsset);
		apiMock.createDiagnosisCase.mockResolvedValue(
			makeCase({
				unitId: 'unit-1',
				speciesId: 'CROP_CABBAGE_SWEET',
				originConversationId: 'conv-1',
			}),
		);
		const view = render(DiagnosisScreenHarness, { props: { client: createTestClient() } });
		await waitFor(() => expect(apiMock.getFarmProfile).toHaveBeenCalledTimes(1));
		await chooseGalleryImage();
		await fireEvent.click(view.getByRole('button', { name: 'Dùng ảnh này' }));
		await waitFor(() =>
			expect(apiMock.createDiagnosisCase).toHaveBeenCalledWith({
				mediaIds: ['media-1'],
				unitId: 'unit-1',
				speciesId: 'CROP_CABBAGE_SWEET',
				originConversationId: 'conv-1',
				idempotencyKey: expect.stringMatching(/^key-photo-/),
			}),
		);
	});

	it('prefills the only household unit when no unit query was provided and allows clearing it', async () => {
		apiMock.getFarmProfile.mockResolvedValue(
			makeProfile([{ id: 'unit-only', speciesId: 'CROP_CABBAGE_SWEET', speciesLabel: 'Cải ngọt' }]),
		);
		apiMock.uploadMediaAsset.mockResolvedValue(mediaAsset);
		apiMock.createDiagnosisCase.mockResolvedValue(
			makeCase({ unitId: 'unit-only', speciesId: 'CROP_CABBAGE_SWEET' }),
		);
		const view = render(DiagnosisScreenHarness, { props: { client: createTestClient() } });
		const unitSelect = await view.findByRole('button', { name: /Đơn vị sản xuất/ });
		await waitFor(() => expect(unitSelect.textContent).toContain('Cải ngọt'));
		await fireEvent.click(unitSelect);
		await fireEvent.click(view.getByRole('option', { name: 'Không gắn đơn vị' }));
		await chooseGalleryImage();
		await fireEvent.click(view.getByRole('button', { name: 'Dùng ảnh này' }));
		await waitFor(() =>
			expect(apiMock.createDiagnosisCase).toHaveBeenCalledWith({
				mediaIds: ['media-1'],
				idempotencyKey: expect.stringMatching(/^key-photo-/),
			}),
		);
	});

	it('uses field context copy instead of crop wording for livestock and aquaculture', async () => {
		(page as unknown as { url: URL }).url = new URL('http://localhost/diagnosis?field=livestock');
		const view = render(DiagnosisScreenHarness, { props: { client: createTestClient() } });
		expect(await view.findByRole('heading', { name: 'Chụp ảnh vật nuôi' })).toBeTruthy();
		expect(await view.findByText('Chăn nuôi')).toBeTruthy();
		view.unmount();

		(page as unknown as { url: URL }).url = new URL('http://localhost/diagnosis?field=aquaculture');
		const second = render(DiagnosisScreenHarness, { props: { client: createTestClient() } });
		expect(await second.findByRole('heading', { name: 'Chụp ảnh thuỷ sản' })).toBeTruthy();
		expect(await second.findByText('Thuỷ sản')).toBeTruthy();
	});

	it.each([
		['QUEUED', 'Ảnh đang chờ máy chủ phân tích…'],
		['DRAFT', 'Đang chuẩn bị phân tích ảnh…'],
		['QUALITY_CHECK', 'Đang kiểm tra chất lượng ảnh…'],
		['ANALYZING', 'Đang phân tích ảnh trên máy chủ. Bạn chờ trong giây lát…'],
	])('renders %s processing state with its status message', async (status, message) => {
		apiMock.uploadMediaAsset.mockResolvedValue(mediaAsset);
		apiMock.createDiagnosisCase.mockResolvedValue(
			makeCase({ status, candidates: [], completedAt: null, errorCode: null }),
		);
		const view = render(DiagnosisScreenHarness, { props: { client: createTestClient() } });
		await chooseGalleryImage();
		await fireEvent.click(view.getByRole('button', { name: 'Dùng ảnh này' }));
		expect(await view.findByText(message)).toBeTruthy();
	});

	it('shows clear fallback and disclaimer for COMPLETED without candidates, and FAILED keeps disclaimer', async () => {
		apiMock.uploadMediaAsset.mockResolvedValue(mediaAsset);
		apiMock.createDiagnosisCase.mockResolvedValueOnce(
			makeCase({ status: 'COMPLETED', candidates: [], selectedCandidateId: null }),
		);
		apiMock.getDiagnosisCase.mockResolvedValue(
			makeCase({ status: 'COMPLETED', candidates: [], selectedCandidateId: null }),
		);
		const view = render(DiagnosisScreenHarness, { props: { client: createTestClient() } });
		await chooseGalleryImage();
		await fireEvent.click(view.getByRole('button', { name: 'Dùng ảnh này' }));
		expect(await view.findByText('Chưa rõ bệnh')).toBeTruthy();
		expect(
			await view.findByText('Kết quả từ AI mang tính tham khảo. Đọc kỹ nhãn thuốc trước khi dùng.'),
		).toBeTruthy();
		view.unmount();

		apiMock.createDiagnosisCase.mockResolvedValue(
			makeCase({
				status: 'FAILED',
				candidates: [],
				errorCode: 'AI_PROVIDER_FAILED',
				completedAt: null,
			}),
		);
		apiMock.getDiagnosisCase.mockResolvedValue(
			makeCase({
				status: 'FAILED',
				candidates: [],
				errorCode: 'AI_PROVIDER_FAILED',
				completedAt: null,
			}),
		);
		const failed = render(DiagnosisScreenHarness, { props: { client: createTestClient() } });
		await chooseGalleryImage();
		await fireEvent.click(failed.getByRole('button', { name: 'Dùng ảnh này' }));
		expect(await failed.findByText('Chưa phân tích được ảnh')).toBeTruthy();
		expect(
			await failed.findByText('Dịch vụ AI đang lỗi. Bạn thử lại sau hoặc chụp ảnh mới nhé.'),
		).toBeTruthy();
		expect(failed.queryByText('Sâu tơ')).toBeNull();
	});

	it('selects a candidate through PATCH, shows retry on API error and updates the result view', async () => {
		apiMock.uploadMediaAsset.mockResolvedValue(mediaAsset);
		apiMock.createDiagnosisCase.mockResolvedValue(makeCase({ selectedCandidateId: null }));
		apiMock.selectDiagnosisCandidate
			.mockRejectedValueOnce(new ApiError('HTTP_500', 'Máy chủ đang bận', 500))
			.mockResolvedValueOnce(makeCase({ selectedCandidateId: 'cand-2' }));
		const view = render(DiagnosisScreenHarness, { props: { client: createTestClient() } });
		await chooseGalleryImage();
		await fireEvent.click(view.getByRole('button', { name: 'Dùng ảnh này' }));
		expect(await view.findByRole('heading', { name: 'Nguồn kết quả' })).toBeTruthy();

		const selectButtons = await view.findAllByRole('button', { name: 'Chọn kết quả này' });
		const secondCandidateButton = selectButtons[1];
		if (!secondCandidateButton) throw new Error('Missing second candidate selection button');
		await fireEvent.click(secondCandidateButton);
		expect(await view.findByText('Chưa lưu được lựa chọn')).toBeTruthy();
		expect(await view.findByText('Máy chủ đang bận')).toBeTruthy();
		await fireEvent.click(view.getByRole('button', { name: 'Thử lại' }));
		await waitFor(() =>
			expect(apiMock.selectDiagnosisCandidate).toHaveBeenCalledWith('case-1', 'cand-2'),
		);
		expect((await view.findAllByText('Đang chọn kết quả này')).length).toBeGreaterThanOrEqual(2);
		expect(await view.findByText('Tin cậy 41%')).toBeTruthy();
	});

	it('reuses uploaded mediaId and the same idempotencyKey when create fails with 409', async () => {
		apiMock.uploadMediaAsset.mockResolvedValue(mediaAsset);
		apiMock.createDiagnosisCase
			.mockRejectedValueOnce(
				new ApiError(
					'IDEMPOTENCY_KEY_CONFLICT',
					'Yêu cầu đã thay đổi so với lần gửi trước. Vui lòng chụp ảnh mới.',
					409,
				),
			)
			.mockResolvedValueOnce(makeCase());
		const view = render(DiagnosisScreenHarness, { props: { client: createTestClient() } });
		await chooseGalleryImage();
		await fireEvent.click(view.getByRole('button', { name: 'Dùng ảnh này' }));
		expect(await view.findByText('Chưa gửi được ảnh chẩn đoán')).toBeTruthy();
		expect(
			await view.findByText('Yêu cầu đã thay đổi so với lần gửi trước. Vui lòng chụp ảnh mới.'),
		).toBeTruthy();
		await fireEvent.click(view.getByRole('button', { name: 'Thử lại' }));
		await waitFor(() => expect(apiMock.createDiagnosisCase).toHaveBeenCalledTimes(2));
		expect(apiMock.uploadMediaAsset).toHaveBeenCalledTimes(1);
		const first = apiMock.createDiagnosisCase.mock.calls[0]?.[0];
		const second = apiMock.createDiagnosisCase.mock.calls[1]?.[0];
		expect(first).toMatchObject({ mediaIds: ['media-1'], idempotencyKey: expect.any(String) });
		expect(second).toEqual(first);
		expect((await view.findAllByText('Sâu tơ')).length).toBeGreaterThan(0);
	});

	it('prevents double-tap online submission from uploading or creating twice', async () => {
		const uploadGate = Promise.withResolvers<MediaAssetResponse>();
		apiMock.uploadMediaAsset.mockReturnValue(uploadGate.promise);
		apiMock.createDiagnosisCase.mockResolvedValue(makeCase());
		const view = render(DiagnosisScreenHarness, { props: { client: createTestClient() } });
		await chooseGalleryImage();
		const button = view.getByRole('button', { name: 'Dùng ảnh này' });
		const first = fireEvent.click(button);
		const second = fireEvent.click(button);
		await Promise.all([first, second]);
		uploadGate.resolve(mediaAsset);
		await waitFor(() => expect(apiMock.createDiagnosisCase).toHaveBeenCalledTimes(1));
		expect(apiMock.uploadMediaAsset).toHaveBeenCalledTimes(1);
		expect((await view.findAllByText('Sâu tơ')).length).toBeGreaterThan(0);
	});

	it('validates media client-side before upload and shows the validation error', async () => {
		mediaMock.validateDiagnosisImage.mockResolvedValueOnce('too-large');
		apiMock.uploadMediaAsset.mockResolvedValue(mediaAsset);
		const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'huge.png', {
			type: 'image/png',
		});
		mediaMock.pickImageFile.mockResolvedValueOnce(file);
		const view = render(DiagnosisScreenHarness, { props: { client: createTestClient() } });
		await fireEvent.click(view.getByRole('button', { name: 'Chọn ảnh từ thư viện' }));
		expect(
			await view.findByText('Ảnh vượt quá dung lượng 5MB. Bạn chọn ảnh nhỏ hơn hoặc chụp lại nhé.'),
		).toBeTruthy();
		expect(view.queryByRole('button', { name: 'Dùng ảnh này' })).toBeNull();
		expect(apiMock.uploadMediaAsset).not.toHaveBeenCalled();
		expect(apiMock.createDiagnosisCase).not.toHaveBeenCalled();
	});

	it('loads a deep-linked ?case= directly and shows a clear 404 error without polling loops', async () => {
		(page as unknown as { url: URL }).url = new URL('http://localhost/diagnosis?case=case-1');
		apiMock.getDiagnosisCase.mockResolvedValue(makeCase());
		const view = render(DiagnosisScreenHarness, { props: { client: createTestClient() } });
		expect((await view.findAllByText('Sâu tơ')).length).toBeGreaterThan(0);
		expect(
			await view.findByText('Kết quả từ AI mang tính tham khảo. Đọc kỹ nhãn thuốc trước khi dùng.'),
		).toBeTruthy();
		view.unmount();

		(page as unknown as { url: URL }).url = new URL('http://localhost/diagnosis?case=missing');
		apiMock.getDiagnosisCase.mockRejectedValue(
			new ApiError('DIAGNOSIS_CASE_NOT_FOUND', 'Không tìm thấy ca chẩn đoán.', 404),
		);
		const missing = render(DiagnosisScreenHarness, { props: { client: createTestClient() } });
		expect(await missing.findByText('Không tải được kết quả chẩn đoán')).toBeTruthy();
		expect(await missing.findByText('Không tìm thấy ca chẩn đoán.')).toBeTruthy();
		expect(await missing.findByRole('button', { name: 'Thử lại' })).toBeTruthy();
		expect(await missing.findByRole('button', { name: 'Chụp ảnh mới' })).toBeTruthy();
		await waitFor(() => expect(apiMock.getDiagnosisCase.mock.calls.length).toBeLessThanOrEqual(2));
		expect(apiMock.getDiagnosisCase).toHaveBeenCalledWith('missing');
	});

	it('links to farm health and invalidates history/farm queries after completion', async () => {
		apiMock.uploadMediaAsset.mockResolvedValue(mediaAsset);
		apiMock.createDiagnosisCase.mockResolvedValue(
			makeCase({ status: 'COMPLETED', unitId: 'unit-1' }),
		);
		const client = createTestClient();
		const invalidateSpy = vi.spyOn(client, 'invalidateQueries');
		const view = render(DiagnosisScreenHarness, { props: { client } });
		await chooseGalleryImage();
		await fireEvent.click(view.getByRole('button', { name: 'Dùng ảnh này' }));
		const farmLink = await view.findByRole('link', { name: 'Xem trong Hồ sơ sản xuất' });
		expect(farmLink.getAttribute('href')).toBe('/farm?unitId=unit-1#farm-health-heading');
		await waitFor(() =>
			expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['diagnosis', 'hh-test', 'history'] }),
		);
		expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['farmProfile', 'hh-test'] });
	});

	it('queues offline with unit/species context and supports discarding the queued photo', async () => {
		const onLineSpy = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
		await appOutbox.clear();
		try {
			apiMock.getFarmProfile.mockResolvedValue(
				makeProfile([
					{ id: 'unit-only', speciesId: 'CROP_CABBAGE_SWEET', speciesLabel: 'Cải ngọt' },
				]),
			);
			const view = render(DiagnosisScreenHarness, { props: { client: createTestClient() } });
			await waitFor(() =>
				expect(view.getByRole('button', { name: /Đơn vị sản xuất/ }).textContent).toContain(
					'Cải ngọt',
				),
			);
			await chooseGalleryImage();
			await fireEvent.click(view.getByRole('button', { name: 'Dùng ảnh này' }));
			expect(await view.findByText('Chưa gửi ảnh — đang chờ mạng')).toBeTruthy();
			await waitFor(() => expect(appOutbox.list()).toHaveLength(1));
			expect(appOutbox.list()[0]).toMatchObject({
				idempotencyKey: expect.stringMatching(/^key-photo-/),
				payload: {
					kind: 'diagnosis_photo',
					unitId: 'unit-only',
					speciesId: 'CROP_CABBAGE_SWEET',
				},
			});
			await fireEvent.click(view.getByRole('button', { name: 'Hủy' }));
			await waitFor(() => expect(appOutbox.list()).toHaveLength(0));
			expect(await view.findByText('Không có ảnh nào đang chờ đồng bộ.')).toBeTruthy();
		} finally {
			onLineSpy.mockRestore();
			await appOutbox.clear();
		}
	});
});
