import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authState } from '#lib/features/auth';
import type * as KernelApi from '#lib/kernel/api';
import {
	ApiError,
	type CarePlansResponse,
	type CareTaskApiItem,
	type CareTodayResponse,
	type FarmProfileFarm,
	type FarmProfileResponse,
	type SafetyStatusResponse,
} from '#lib/kernel/api';
import { page } from '$app/state';
import FarmProfileScreen from '../components/FarmProfileScreen.svelte';
import { buildUnitPatch, healthStatusMeta, unitToForm } from '../profile-model';
import FarmProfileHarness from './FarmProfileHarness.svelte';

const apiMock = vi.hoisted(() => ({
	getFarmProfile: vi.fn(),
	patchFarmProfile: vi.fn(),
	patchProductionUnit: vi.fn(),
	patchFarmSite: vi.fn(),
	getCarePlans: vi.fn(),
	getCareToday: vi.fn(),
	getSafetyStatus: vi.fn(),
	evaluateSafetyCheck: vi.fn(),
}));

vi.mock('#lib/kernel/api', async (importOriginal) => {
	const actual = await importOriginal<typeof KernelApi>();
	return { ...actual, api: apiMock };
});

const now = new Date();
const future = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000).toISOString();
const recent = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString();

function makeFarm(overrides: Partial<FarmProfileFarm> = {}): FarmProfileFarm {
	return {
		id: 'farm-1',
		householdId: 'hh-1',
		displayName: 'Vườn E2E',
		provinceCode: '01',
		communeCode: '00001',
		type: 'GARDEN',
		status: 'ACTIVE',
		isDefault: true,
		areaM2: 120,
		purpose: 'Trồng rau sạch',
		soilType: 'Đất thịt',
		soilNotes: 'Tơi xốp',
		baselineInputNote: 'Chưa dùng thuốc',
		expectedStartAt: '2026-12-20T00:00:00.000Z',
		waterSource: 'Nước mưa',
		profileProvenance: [
			{ path: 'displayName', value: 'Vườn E2E', source: 'user_voice', status: 'confirmed' },
			{ path: 'areaM2', value: 120, source: 'photo_ocr', status: 'approx', confidence: 0.9 },
		],
		profileVersion: 3,
		updatedBy: 'acc-1',
		createdAt: recent,
		updatedAt: recent,
		location: { provinceCode: '01', communeCode: '00001' },
		...overrides,
	};
}

function makeProfile(overrides: Partial<FarmProfileResponse> = {}): FarmProfileResponse {
	return {
		farm: makeFarm(),
		sites: [
			{
				id: 'site-1',
				farmId: 'farm-1',
				type: 'LUONG',
				name: 'Luống cải',
				areaM2: 20,
				areaPrecision: 'EXACT',
				status: 'ACTIVE',
				createdAt: recent,
				updatedAt: recent,
				units: [
					{
						id: 'unit-1',
						siteId: 'site-1',
						domain: 'CROP',
						speciesId: 'CROP_CABBAGE_SWEET',
						speciesLabel: 'Cải ngọt',
						catalogStatus: 'VERIFIED',
						variety: 'F1',
						purpose: 'Ăn tươi',
						startDate: '2026-12-01T00:00:00.000Z',
						plantingMethod: 'Gieo hạt',
						areaM2: 10,
						plantCount: 20,
						status: 'ACTIVE',
						createdAt: recent,
						updatedAt: recent,
					},
				],
			},
		],
		care: [
			{
				id: 'event-1',
				householdId: 'hh-1',
				unitId: 'unit-1',
				siteId: 'site-1',
				eventType: 'WATERING',
				occurredAt: recent,
				timePrecision: 'DAY',
				source: 'MANUAL',
				payload: { note: 'tưới sáng' },
				correctsEventId: null,
				createdAt: recent,
			},
		],
		plan: { available: false, items: [], activePlan: null, tasks: [] },
		safety: {
			available: false,
			profile: { groups: ['children', 'elderly'] },
			items: [],
			windows: [],
			latestCheck: null,
		},
		health: {
			available: true,
			summary: {
				totalCases: 3,
				recentCaseCount: 3,
				latestCaseId: 'case-1',
				latestStatus: 'COMPLETED',
				latestAt: recent,
				statusCounts: { ANALYZING: 1, COMPLETED: 1, NEEDS_RETAKE: 1, FAILED: 0 },
				riskLevel: 'MEDIUM',
				warnings: ['ANALYSIS_IN_PROGRESS'],
			},
			cases: [
				{
					caseId: 'case-1',
					status: 'COMPLETED',
					subjectDomain: 'CROP',
					unitId: 'unit-1',
					siteId: 'site-1',
					originConversationId: null,
					selectedCandidateId: 'cand-1',
					createdAt: recent,
					completedAt: recent,
					primaryCandidate: {
						candidateId: 'cand-1',
						profileId: 'profile-1',
						knowledgeVersion: 2,
						label: 'Bệnh sương mai',
						confidence: 0.82,
						severity: 'MEDIUM',
						observedSymptoms: ['lá vàng', 'đốm trắng'],
						adviceRefs: ['KB-1'],
						chemicalAllowed: false,
						rank: 1,
					},
					feedback: {
						id: 'fb-1',
						rating: 'HELPFUL',
						actualResult: 'Đỡ sau 3 ngày',
						note: 'Theo dõi thêm',
						createdAt: recent,
					},
				},
				{
					caseId: 'case-2',
					status: 'NEEDS_RETAKE',
					subjectDomain: 'CROP',
					unitId: null,
					siteId: null,
					originConversationId: null,
					selectedCandidateId: null,
					createdAt: recent,
					completedAt: null,
					primaryCandidate: null,
					feedback: null,
				},
				{
					caseId: 'case-3',
					status: 'ANALYZING',
					subjectDomain: 'CROP',
					unitId: null,
					siteId: null,
					originConversationId: null,
					selectedCandidateId: null,
					createdAt: recent,
					completedAt: null,
					primaryCandidate: null,
					feedback: null,
				},
			],
		},
		...overrides,
	};
}

const plansResponse: CarePlansResponse = {
	items: [
		{
			id: 'plan-1',
			planId: 'plan-1',
			householdId: 'hh-1',
			unitId: 'unit-1',
			templateId: 'tpl-cai',
			templateVersion: 1,
			status: 'ACTIVE',
			startDate: '2026-12-01',
			confirmedAt: recent,
			createdAt: recent,
			updatedAt: recent,
			tasks: [
				{
					id: 'task-1',
					taskId: 'task-1',
					planId: 'plan-1',
					unitId: 'unit-1',
					title: 'Tưới sáng cho cải',
					taskType: 'watering',
					instructions: null,
					dueDate: '2026-12-18',
					dueTime: '06:30',
					status: 'PENDING',
					safetyRequired: false,
					completedEventId: null,
					completedAt: null,
					skippedReason: null,
					version: 1,
					unit: {
						id: 'unit-1',
						speciesId: 'CROP_CABBAGE_SWEET',
						speciesLabel: 'Cải ngọt',
						siteId: 'site-1',
						siteName: 'Luống cải',
					},
					plan: {
						id: 'plan-1',
						status: 'ACTIVE',
						unitId: 'unit-1',
						templateId: 'tpl-cai',
						templateVersion: 1,
						startDate: '2026-12-01',
					},
					createdAt: recent,
					updatedAt: recent,
				},
			],
		},
	],
};

const todayTask: CareTaskApiItem = {
	...plansResponse.items[0].tasks[0],
	plan: {
		id: 'plan-1',
		status: 'ACTIVE',
		unitId: 'unit-1',
		templateId: 'tpl-cai',
		templateVersion: 1,
		startDate: '2026-12-01',
	},
	actions: {
		action: 'COMPLETE',
		canComplete: true,
		canSkip: true,
		canReschedule: true,
		safetyFlowRequired: false,
		safetyFlowIntent: null,
	},
};

const todayResponse: CareTodayResponse = {
	timezone: 'Asia/Ho_Chi_Minh',
	date: '2026-12-18',
	overdue: [],
	today: [todayTask],
	tomorrow: [],
};

const safetyStatusResponse: SafetyStatusResponse = {
	verdict: 'A',
	dataCompleteness: 100,
	reasonCodes: [],
	windows: [
		{
			windowId: 'win-1',
			householdId: 'hh-1',
			unitId: 'unit-1',
			sourceEventId: 'event-1',
			outputType: 'PRODUCE',
			productKey: 'ABAGREEN_3_6EC',
			productVersion: 1,
			withholdDays: 7,
			appliedAt: recent,
			safeFrom: future,
			status: 'ACTIVE',
			policyVersion: 'p1',
			supersedesId: null,
			createdAt: recent,
		},
	],
	warnings: [],
	evidenceRefs: [],
	policyVersion: 'p1',
	rulePackVersion: 'r1',
	disclaimer: 'Đánh giá sơ bộ dựa trên dữ liệu đã ghi, không thay thế xét nghiệm dư lượng.',
};

function mockSuccess(profile = makeProfile()): void {
	apiMock.getFarmProfile.mockResolvedValue(profile);
	apiMock.getCarePlans.mockResolvedValue(plansResponse);
	apiMock.getCareToday.mockResolvedValue(todayResponse);
	apiMock.getSafetyStatus.mockResolvedValue(safetyStatusResponse);
}

describe('Hồ sơ sản xuất /farm', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		(page as unknown as { url: URL }).url = new URL('http://localhost/farm');
		authState.session = {
			account: {
				accountId: 'acc-1',
				loginIdentifier: 'lan@nomogreen.local',
				role: 'FARMER',
				status: 'ACTIVE',
			},
			household: {
				householdId: 'hh-1',
				displayName: 'Nguyễn Thị Lan',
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

	it('render đủ 5 khối, provenance, kế hoạch/sức khỏe/an toàn từ dữ liệu thật', async () => {
		mockSuccess();
		const { getByRole, getByText, getAllByText, findByText } = render(FarmProfileHarness);

		expect(await findByText('Vườn E2E')).toBeTruthy();
		for (const heading of ['Vườn', 'Chăm sóc', 'Kế hoạch', 'Sức khỏe', 'An toàn']) {
			expect(getByRole('heading', { level: 2, name: heading })).toBeTruthy();
		}

		expect(getByText('120 m²')).toBeTruthy();
		expect(getByText('Trồng rau sạch')).toBeTruthy();
		expect(getByText('Giọng nói')).toBeTruthy();
		expect(getByText('AI đọc ảnh')).toBeTruthy();
		expect(getByText('Luống cải')).toBeTruthy();
		expect(getAllByText('Cải ngọt').length).toBeGreaterThan(0);
		expect(getAllByText('Tưới nước').length).toBeGreaterThan(0);
		expect(getByText('tưới sáng')).toBeTruthy();

		expect(getByText('Kế hoạch đang chạy')).toBeTruthy();
		expect(getByText('Tưới sáng cho cải')).toBeTruthy();

		expect(getByText('Bệnh sương mai')).toBeTruthy();
		expect(getByText(/82%/)).toBeTruthy();
		expect(getByText(/Đã chọn đề xuất này/)).toBeTruthy();
		expect(getByText('Hữu ích')).toBeTruthy();
		expect(getByText(/Đỡ sau 3 ngày/)).toBeTruthy();
		expect(getAllByText('Cần chụp lại').length).toBeGreaterThan(0);
		expect(getAllByText('Đang phân tích').length).toBeGreaterThan(0);
		expect(getByText('Trung bình')).toBeTruthy();

		expect(getByText('Trẻ nhỏ')).toBeTruthy();
		expect(getByText('Người cao tuổi')).toBeTruthy();
		expect(await findByText('Mức A — An toàn')).toBeTruthy();
		expect(await findByText(/ABAGREEN_3_6EC/)).toBeTruthy();
		expect(getByText(/không thay thế xét nghiệm dư lượng/)).toBeTruthy();
		expect(
			getByRole('heading', { level: 3, name: 'Đánh giá sản phẩm (VietGAP nội bộ)' }),
		).toBeTruthy();
		expect(getByRole('button', { name: 'Đánh giá VietGAP nội bộ' })).toBeTruthy();
		expect(getAllByText('Cải ngọt').length).toBeGreaterThan(0);
		expect(apiMock.patchFarmProfile).not.toHaveBeenCalled();
	});

	it('đọc unitId, cuộn tới khối sức khỏe sau lazy load và làm nổi ca của đơn vị', async () => {
		mockSuccess();
		(page as unknown as { url: URL }).url = new URL(
			'http://localhost/farm?unitId=unit-1#farm-health-heading',
		);
		const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
		let scrolledElementId = '';
		HTMLElement.prototype.scrollIntoView = vi.fn(function (this: HTMLElement) {
			scrolledElementId = this.id;
		});
		try {
			const { findByRole, findByText } = render(FarmProfileScreen);
			expect(await findByText('Vườn E2E')).toBeTruthy();
			const healthHeading = await findByRole('heading', { level: 2, name: 'Sức khỏe' });
			expect(healthHeading.id).toBe('farm-health-heading');
			await waitFor(() => expect(scrolledElementId).toBe('farm-health-heading'));
			const focusedCase = await findByRole('article', { name: 'Ca gần nhất' });
			expect(focusedCase.getAttribute('aria-current')).toBe('true');
		} finally {
			HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
		}
	});

	it('rỗng từng khối có cấu trúc, không null/vỡ', async () => {
		mockSuccess({
			farm: null,
			sites: [],
			care: [],
			plan: { available: false, items: [], activePlan: null, tasks: [] },
			safety: { available: false, profile: null, items: [], windows: [], latestCheck: null },
			health: {
				available: true,
				summary: {
					totalCases: 0,
					recentCaseCount: 0,
					latestCaseId: null,
					latestStatus: null,
					latestAt: null,
					statusCounts: { ANALYZING: 0, COMPLETED: 0, NEEDS_RETAKE: 0, FAILED: 0 },
					riskLevel: 'NONE',
					warnings: [],
				},
				cases: [],
			},
		});
		apiMock.getCarePlans.mockResolvedValue({ items: [] });
		apiMock.getCareToday.mockResolvedValue({
			timezone: 'Asia/Ho_Chi_Minh',
			date: '2026-12-18',
			overdue: [],
			today: [],
			tomorrow: [],
		});
		apiMock.getSafetyStatus.mockResolvedValue({
			verdict: 'A',
			dataCompleteness: 0,
			reasonCodes: [],
			windows: [],
			warnings: [],
			evidenceRefs: [],
			policyVersion: 'p1',
			rulePackVersion: 'r1',
		});

		const { findByText, getAllByText, getByText } = render(FarmProfileHarness);

		expect(await findByText('Chưa có hồ sơ vườn')).toBeTruthy();
		expect(getByText('Chưa có khu vực sản xuất')).toBeTruthy();
		expect(getByText('Chưa có ghi nhận nào')).toBeTruthy();
		expect(getByText('Chưa có kế hoạch chăm sóc đang chạy')).toBeTruthy();
		expect(getAllByText('Chưa có ca chẩn đoán nào').length).toBeGreaterThan(0);
		expect(getByText('Hộ chưa khai báo nhóm cần chú ý.')).toBeTruthy();
		expect(getByText('Chưa có cửa sổ cách ly đang hiệu lực')).toBeTruthy();
		expect(getByText('Chưa có đơn vị sản xuất để đánh giá')).toBeTruthy();
	});

	it('lỗi tải hồ sơ có thông báo và nút thử lại', async () => {
		apiMock.getFarmProfile
			.mockRejectedValueOnce(new ApiError('NETWORK_ERROR', 'Không thể kết nối máy chủ.', 0))
			.mockResolvedValueOnce(makeProfile());
		apiMock.getCarePlans.mockResolvedValue(plansResponse);
		apiMock.getCareToday.mockResolvedValue(todayResponse);
		apiMock.getSafetyStatus.mockResolvedValue(safetyStatusResponse);

		const { findByText, getByRole } = render(FarmProfileHarness);

		expect(await findByText('Chưa tải được hồ sơ sản xuất')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(await findByText('Vườn E2E')).toBeTruthy();
		expect(apiMock.getFarmProfile).toHaveBeenCalledTimes(2);
	});

	it('validate form, sửa trường có gửi profileVersion, reload giữ dữ liệu mới và xử lý 409 không ghi đè', async () => {
		const profile = makeProfile();
		mockSuccess(profile);
		const updatedFarm = makeFarm({ areaM2: 150, purpose: 'Rau sạch', profileVersion: 4 });
		apiMock.getFarmProfile
			.mockResolvedValueOnce(profile)
			.mockResolvedValueOnce(makeProfile({ farm: updatedFarm }))
			.mockResolvedValueOnce(
				makeProfile({
					farm: makeFarm({ ...updatedFarm, purpose: 'Nơi khác đổi', profileVersion: 5 }),
				}),
			);
		apiMock.patchFarmProfile
			.mockResolvedValueOnce(updatedFarm)
			.mockRejectedValueOnce(
				new ApiError('PROFILE_VERSION_CONFLICT', 'Hồ sơ đã được cập nhật ở nơi khác.', 409),
			);

		const { findByText, getByRole, getByLabelText, getByText, queryByText } =
			render(FarmProfileHarness);

		expect(await findByText('Vườn E2E')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Sửa hồ sơ vườn' }));
		expect(apiMock.patchFarmProfile).not.toHaveBeenCalled();

		await fireEvent.input(getByLabelText('Diện tích (m²)'), { target: { value: '-5' } });
		await fireEvent.click(getByRole('button', { name: 'Lưu thay đổi' }));
		expect(getByText('Phải là số lớn hơn 0.')).toBeTruthy();
		expect(apiMock.patchFarmProfile).not.toHaveBeenCalled();

		await fireEvent.input(getByLabelText('Diện tích (m²)'), { target: { value: '150' } });
		await fireEvent.input(getByLabelText('Mục đích'), { target: { value: 'Rau sạch' } });
		await fireEvent.click(getByRole('button', { name: 'Lưu thay đổi' }));

		await waitFor(() => {
			expect(apiMock.patchFarmProfile).toHaveBeenCalledTimes(1);
			expect(apiMock.patchFarmProfile).toHaveBeenCalledWith(
				expect.objectContaining({ profileVersion: 3, areaM2: 150, purpose: 'Rau sạch' }),
			);
		});
		expect(await findByText('150 m²')).toBeTruthy();
		expect(getByText('Rau sạch')).toBeTruthy();

		// Stale: another change happened server-side before this save.
		await fireEvent.click(getByRole('button', { name: 'Sửa hồ sơ vườn' }));
		await fireEvent.input(getByLabelText('Diện tích (m²)'), { target: { value: '200' } });
		await fireEvent.click(getByRole('button', { name: 'Lưu thay đổi' }));
		expect(await findByText('Dữ liệu đã thay đổi ở nơi khác')).toBeTruthy();
		expect(apiMock.patchFarmProfile).toHaveBeenCalledTimes(2);
		expect(apiMock.getFarmProfile).toHaveBeenCalledTimes(2);

		await fireEvent.click(getByRole('button', { name: 'Tải lại hồ sơ' }));
		expect(await findByText('Nơi khác đổi')).toBeTruthy();
		expect(apiMock.getFarmProfile).toHaveBeenCalledTimes(3);
		await waitFor(() => {
			expect(queryByText('Dữ liệu đã thay đổi ở nơi khác')).toBeNull();
		});
	});

	it('sửa unit/site qua PATCH đúng endpoint và validate số/ngày', async () => {
		mockSuccess();
		apiMock.patchProductionUnit.mockResolvedValue({});
		apiMock.patchFarmSite.mockResolvedValue({});
		const updatedProfile = makeProfile();
		updatedProfile.sites[0].units[0].plantCount = 40;
		updatedProfile.sites[0].units[0].areaM2 = 25;
		apiMock.getFarmProfile.mockResolvedValueOnce(makeProfile()).mockResolvedValue(updatedProfile);

		const { findByText, findByLabelText, getByRole, getByLabelText, getByText, queryByLabelText } =
			render(FarmProfileHarness);

		expect(await findByText('Vườn E2E')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Sửa đơn vị Cải ngọt' }));
		await fireEvent.input(getByLabelText('Số lượng cây/con'), { target: { value: '1.5' } });
		await fireEvent.click(getByRole('button', { name: 'Lưu thay đổi' }));
		expect(getByText('Phải là số nguyên lớn hơn 0.')).toBeTruthy();
		expect(apiMock.patchProductionUnit).not.toHaveBeenCalled();

		await fireEvent.input(getByLabelText('Số lượng cây/con'), { target: { value: '40' } });
		await fireEvent.input(getByLabelText('Diện tích (m²)'), { target: { value: '25' } });
		await fireEvent.click(getByRole('button', { name: 'Lưu thay đổi' }));
		await waitFor(() => {
			expect(apiMock.patchProductionUnit).toHaveBeenCalledWith(
				'unit-1',
				expect.objectContaining({ areaM2: 25, plantCount: 40 }),
			);
		});
		await waitFor(() => {
			expect(queryByLabelText('Loại cây/con')).toBeNull();
		});

		await fireEvent.click(getByRole('button', { name: 'Sửa khu vực Luống cải' }));
		await fireEvent.input(await findByLabelText(/Tên khu vực/), {
			target: { value: 'Luống cải mới' },
		});
		await fireEvent.click(getByRole('button', { name: 'Lưu thay đổi' }));
		await waitFor(() => {
			expect(apiMock.patchFarmSite).toHaveBeenCalledWith(
				'site-1',
				expect.objectContaining({ name: 'Luống cải mới' }),
			);
		});
	});

	it('validate ngày không hợp lệ và nhãn trạng thái FAILED', () => {
		const unit = makeProfile().sites[0].units[0];
		const result = buildUnitPatch(unit, { ...unitToForm(unit), startDate: '2026-02-30' });
		expect(result.payload).toBeNull();
		expect(result.errors.startDate).toBe('Ngày không hợp lệ.');
		expect(healthStatusMeta('FAILED')).toEqual({ label: 'Phân tích lỗi', tone: 'danger' });
	});
});
