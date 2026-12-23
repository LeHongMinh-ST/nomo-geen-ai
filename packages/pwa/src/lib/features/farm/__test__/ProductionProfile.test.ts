import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authState } from '#lib/features/auth';
import type * as KernelApi from '#lib/kernel/api';
import {
	ApiError,
	type FarmProfileFarm,
	type FarmProfileResponse,
	type FarmUnitGrowth,
} from '#lib/kernel/api';
import { goto } from '$app/navigation';
import { page } from '$app/state';
import FarmProfileScreen from '../components/FarmProfileScreen.svelte';
import {
	buildProfilePatch,
	buildUnitPatch,
	healthOverview,
	healthStatusMeta,
	profileToForm,
	safetyWindowToData,
	unitToForm,
} from '../profile-model';
import FarmProfileHarness from './FarmProfileHarness.svelte';

function setPageUrl(url: string): void {
	Object.assign(page, { url: new URL(url) });
}

function openView(view: string): void {
	setPageUrl(`http://localhost/farm?view=${view}`);
}

const apiMock = vi.hoisted(() => ({
	getFarmProfile: vi.fn(),
	patchFarmProfile: vi.fn(),
	patchProductionUnit: vi.fn(),
	patchFarmSite: vi.fn(),
	evaluateSafetyCheck: vi.fn(),
	completeCareTask: vi.fn(),
}));

vi.mock('#lib/kernel/api', async (importOriginal) => {
	const actual = await importOriginal<typeof KernelApi>();
	return { ...actual, api: apiMock };
});

vi.mock('$app/navigation', async (importOriginal) => ({
	...(await importOriginal<object>()),
	goto: vi.fn(),
}));

const now = new Date();
const future = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000).toISOString();
const recent = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString();

function makeFarm(overrides: Partial<FarmProfileFarm> = {}): FarmProfileFarm {
	return {
		id: 'farm-1',
		householdId: 'hh-1',
		displayName: 'Vườn E2E',
		provinceCode: '01',
		communeCode: '00004',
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
		location: { provinceCode: '01', communeCode: '00004' },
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
		plan: {
			available: true,
			activePlan: {
				id: 'plan-1',
				unitId: 'unit-1',
				templateId: 'tpl-cai',
				templateVersion: 1,
				startDate: '2026-12-01',
				status: 'ACTIVE',
			},
			tasks: [
				{
					id: 'task-1',
					code: 'watering',
					title: 'Tưới sáng cho cải',
					status: 'PENDING',
					dueOn: '2026-12-18',
					safetyRequired: false,
					unitId: 'unit-1',
					completedEventId: null,
				},
			],
			items: [],
		},
		safety: {
			available: true,
			profile: { groups: ['children', 'elderly'] },
			items: [],
			windows: [
				{
					id: 'win-1',
					windowId: 'win-1',
					unitId: 'unit-1',
					outputType: 'PRODUCE',
					productKey: 'ABAGREEN_3_6EC',
					withholdDays: 7,
					appliedAt: recent,
					safeFrom: future,
					status: 'ACTIVE',
				},
			],
			latestCheck: {
				id: 'check-1',
				unitId: 'unit-1',
				checkType: 'PRE_ACTION',
				verdict: 'A',
				dataCompleteness: 100,
				reasonCodes: [],
				createdAt: recent,
			},
			disclaimer: 'Đánh giá sơ bộ dựa trên dữ liệu đã ghi, không thay thế xét nghiệm dư lượng.',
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

function growthOfUnit(): FarmUnitGrowth {
	return {
		unitId: 'unit-1',
		speciesLabel: 'Cải ngọt',
		siteName: 'Luống cải',
		startDate: '2026-12-01',
		ageDays: 10,
		hasPlan: false,
		canPlan: true,
		growth: {
			estimated: true,
			ageDays: 10,
			stages: [
				{ label: 'Gieo trồng', startDay: 0 },
				{ label: 'Chăm sóc', startDay: 7 },
			],
			stageIndex: 1,
			expectedHarvestDate: '2026-12-31',
		},
	};
}

function mockSuccess(profile = makeProfile()): void {
	apiMock.getFarmProfile.mockResolvedValue(profile);
}

describe('Hồ sơ sản xuất /farm', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		setPageUrl('http://localhost/farm');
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

	it('trang chính gọn: nơi trồng, giai đoạn, việc cần làm, chỉ số và lối vào từng màn', async () => {
		mockSuccess(
			makeProfile({
				growth: [growthOfUnit()],
				safety: {
					...makeProfile().safety,
					standards: [{ unitId: 'unit-1', passed: 2, total: 4, checkedAt: recent }],
				},
			}),
		);
		const { getByRole, findByText, queryByText } = render(FarmProfileHarness);

		expect(await findByText('Vườn E2E')).toBeTruthy();
		expect(getByRole('heading', { level: 1, name: 'Hồ sơ sản xuất' })).toBeTruthy();
		expect(getByRole('button', { name: 'Luống cải', pressed: true })).toBeTruthy();
		expect(getByRole('heading', { level: 2, name: 'Cải ngọt, 10 ngày' })).toBeTruthy();
		expect(getByRole('list', { name: 'Giai đoạn phát triển' }).textContent).toContain('Hôm nay');
		expect(getByRole('button', { name: 'Đã làm: Tưới sáng cho cải' })).toBeTruthy();
		expect(getByRole('button', { name: /Có bệnh/ })).toBeTruthy();
		expect(getByRole('button', { name: 'Chưa có Đã thu' })).toBeTruthy();
		expect(getByRole('button', { name: /2\/4 đạt/ })).toBeTruthy();
		expect(getByRole('button', { name: /^Nhật ký chăm sóc/ })).toBeTruthy();
		// The details live on their own screens.
		for (const detail of ['Trồng rau sạch', 'tưới sáng', 'Ca gần nhất', 'Nhóm cần chú ý']) {
			expect(queryByText(detail)).toBeNull();
		}

		await fireEvent.click(getByRole('button', { name: /^Kế hoạch và lịch nhắc/ }));
		expect(goto).toHaveBeenCalledWith('/farm?view=plan&siteId=site-1', {
			state: { fromGarden: true },
		});
	});

	it('mỗi màn con hiện đủ chi tiết từ dữ liệu thật', async () => {
		mockSuccess();
		openView('garden');
		const garden = render(FarmProfileHarness);
		expect(await garden.findByText('Vườn E2E')).toBeTruthy();
		expect(garden.getByRole('heading', { level: 1, name: 'Khu vườn của bạn' })).toBeTruthy();
		for (const text of ['~120 m²', 'Trồng rau sạch', 'Giọng nói', 'AI đọc ảnh', 'Luống cải']) {
			expect(garden.getByText(text)).toBeTruthy();
		}
		garden.unmount();

		openView('care');
		const care = render(FarmProfileHarness);
		expect(await care.findByText('Tưới nước')).toBeTruthy();
		expect(care.getByText('tưới sáng')).toBeTruthy();
		care.unmount();

		openView('plan');
		const plan = render(FarmProfileHarness);
		expect(await plan.findByText('Kế hoạch đang chạy')).toBeTruthy();
		expect(plan.getByText('Tưới sáng cho cải')).toBeTruthy();
		expect(plan.getByRole('heading', { level: 2, name: 'Lịch nhắc chăm sóc' })).toBeTruthy();
		plan.unmount();

		openView('health');
		const health = render(FarmProfileHarness);
		expect(await health.findByText('Bệnh sương mai')).toBeTruthy();
		for (const text of [/82%/, /Đã chọn đề xuất này/, 'Hữu ích', /Đỡ sau 3 ngày/, 'Trung bình']) {
			expect(health.getByText(text)).toBeTruthy();
		}
		expect(health.getAllByText('Chưa có kết quả').length).toBeGreaterThan(0);
		expect(health.getAllByText('Đang phân tích').length).toBeGreaterThan(0);
		health.unmount();

		openView('product');
		const product = render(FarmProfileHarness);
		expect(await product.findByText('Mức A — An toàn')).toBeTruthy();
		for (const text of ['Trẻ nhỏ', 'Người cao tuổi', /không thay thế xét nghiệm dư lượng/]) {
			expect(product.getByText(text)).toBeTruthy();
		}
		expect(product.getByText(/ABAGREEN_3_6EC/)).toBeTruthy();
		expect(
			product.getByRole('heading', { level: 3, name: 'Đánh giá sản phẩm (VietGAP nội bộ)' }),
		).toBeTruthy();
		expect(product.getByRole('button', { name: 'Đánh giá VietGAP nội bộ' })).toBeTruthy();
		expect(apiMock.patchFarmProfile).not.toHaveBeenCalled();
	});

	it('link cũ tới khối sức khỏe mở đúng màn và làm nổi ca của đơn vị', async () => {
		mockSuccess();
		setPageUrl('http://localhost/farm?unitId=unit-1#farm-health-heading');
		const { findByRole } = render(FarmProfileScreen);
		expect(await findByRole('heading', { level: 1, name: 'Sức khỏe cây, con' })).toBeTruthy();
		const focusedCase = await findByRole('article', { name: 'Ca gần nhất' });
		expect(focusedCase.getAttribute('aria-current')).toBe('true');
		// Opened by a link, so Back shows the garden instead of leaving the app.
		await fireEvent.click(await findByRole('button', { name: 'Quay lại' }));
		expect(goto).toHaveBeenCalledWith('/farm', { replaceState: true });
	});

	it('highlights the task from a /farm?taskId deep link', async () => {
		setPageUrl('http://localhost/farm?taskId=task-1');
		mockSuccess();
		const { findByText } = render(FarmProfileHarness);

		const task = (await findByText('Tưới sáng cho cải')).closest('article');
		expect(task?.getAttribute('data-task-id')).toBe('task-1');
		expect(task?.getAttribute('data-highlighted')).toBe('true');
	});

	it('rỗng từng khối có cấu trúc, không null/vỡ', async () => {
		mockSuccess({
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
					statusCounts: { ANALYZING: 0, COMPLETED: 0, NEEDS_RETAKE: 0, FAILED: 0 },
					riskLevel: 'NONE',
					warnings: [],
				},
				cases: [],
			},
		});

		const main = render(FarmProfileHarness);
		expect(await main.findByText('Chưa có hồ sơ vườn')).toBeTruthy();
		main.unmount();
		const expected = {
			garden: ['Chưa có hồ sơ vườn', 'Chưa có nơi trồng, nuôi'],
			care: ['Chưa có ghi nhận nào'],
			plan: ['Chưa có kế hoạch chăm sóc đang chạy'],
			health: ['Chưa có ca chẩn đoán nào'],
			product: [
				'Hộ chưa khai báo nhóm cần chú ý.',
				'Chưa có cửa sổ cách ly đang hiệu lực',
				'Chưa có đơn vị sản xuất để đánh giá',
			],
		};
		for (const [view, texts] of Object.entries(expected)) {
			openView(view);
			const screen = render(FarmProfileHarness);
			for (const text of texts) {
				expect((await screen.findAllByText(text)).length).toBeGreaterThan(0);
			}
			screen.unmount();
		}
	});

	it('lỗi tải hồ sơ có thông báo và nút thử lại', async () => {
		apiMock.getFarmProfile
			.mockRejectedValueOnce(new ApiError('NETWORK_ERROR', 'Không thể kết nối máy chủ.', 0))
			.mockResolvedValueOnce(makeProfile());

		const { findByText, getByRole } = render(FarmProfileHarness);

		expect(await findByText('Chưa tải được hồ sơ sản xuất')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(await findByText('Vườn E2E')).toBeTruthy();
		expect(apiMock.getFarmProfile).toHaveBeenCalledTimes(2);
	});

	it('validate form, sửa trường có gửi profileVersion, reload giữ dữ liệu mới và xử lý 409 không ghi đè', async () => {
		const profile = makeProfile();
		openView('garden');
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
		expect(await findByText('~150 m²')).toBeTruthy();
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
		openView('garden');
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

		await fireEvent.click(getByRole('button', { name: 'Sửa nơi trồng, nuôi Luống cải' }));
		await fireEvent.input(await findByLabelText(/Tên nơi trồng, nuôi/), {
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

	it('builds domain, speciesId and stockCount patches for livestock/aquaculture units', () => {
		const unit = makeProfile().sites[0].units[0];
		const livestock = buildUnitPatch(unit, {
			...unitToForm(unit),
			domain: 'LIVESTOCK',
			speciesLabel: 'Gà',
			speciesId: 'LIVESTOCK_CHICKEN',
			stockCount: '12',
		});
		expect(livestock.errors).toEqual({});
		expect(livestock.payload).toMatchObject({
			domain: 'LIVESTOCK',
			speciesLabel: 'Gà',
			speciesId: 'LIVESTOCK_CHICKEN',
			stockCount: 12,
		});

		const aqua = buildUnitPatch(unit, {
			...unitToForm(unit),
			domain: 'AQUA',
			speciesLabel: 'Tôm sú',
			speciesId: 'AQUA_SHRIMP',
			stockCount: '300',
		});
		expect(aqua.errors).toEqual({});
		expect(aqua.payload).toMatchObject({
			domain: 'AQUA',
			speciesLabel: 'Tôm sú',
			speciesId: 'AQUA_SHRIMP',
			stockCount: 300,
		});
	});

	it('không hiện sản lượng hay điểm đánh giá khi chưa có nguồn thật', async () => {
		openView('product');
		mockSuccess();
		const { findByText, queryByText } = render(FarmProfileHarness);
		expect(await findByText('Chưa ghi lần thu hoạch nào')).toBeTruthy();
		for (const fake of [/120 kg/, /Giữa tháng 1/, /4\.8/, /lượt đánh giá/, /health #28/]) {
			expect(queryByText(fake)).toBeNull();
		}
	});

	it('hiện giai đoạn ước tính, tổng thu thật và trạng thái an toàn từng đợt', async () => {
		mockSuccess(
			makeProfile({
				growth: [growthOfUnit()],
				harvest: {
					units: [
						{
							unitId: 'unit-1',
							count: 2,
							totals: [
								{ quantity: 8, unit: 'kg', approx: true },
								{ quantity: 10, unit: 'bó', approx: false },
							],
							withoutQuantity: 0,
							yieldKgPerM2: 0.4,
							qualityCounts: { good: 2 },
							safetyCounts: { CLEAR: 0, UNKNOWN: 1, WITHIN_WITHHOLD: 1 },
							records: [
								{
									eventId: 'h1',
									unitId: 'unit-1',
									harvestedAt: '2026-12-20T00:00:00.000Z',
									timePrecision: 'DAY',
									quantity: 8,
									quantityUnit: 'kg',
									quantityApprox: true,
									quality: 'good',
									purpose: 'family',
									safety: 'WITHIN_WITHHOLD',
									safeFrom: null,
								},
							],
						},
					],
				},
			}),
		);
		openView('plan');
		const plan = render(FarmProfileHarness);
		expect(await plan.findByText('Giai đoạn: Chăm sóc')).toBeTruthy();
		expect(plan.getByText('Dự kiến thu 31/12/2026')).toBeTruthy();
		expect(plan.getByText('Ước tính theo ngày trồng và quy trình mẫu.')).toBeTruthy();
		expect(plan.getByRole('button', { name: 'Tạo lịch chăm sóc Cải ngọt' })).toBeTruthy();
		plan.unmount();

		openView('product');
		const { findByText, getByText } = render(FarmProfileHarness);
		expect(await findByText('~8 kg + 10 bó')).toBeTruthy();
		expect(getByText(/Năng suất 0,4 kg\/m²/)).toBeTruthy();
		expect(getByText('Thu khi chưa hết cách ly')).toBeTruthy();
		expect(getByText('Tốt: 2')).toBeTruthy();
	});

	it('không bao giờ kết luận cây tốt khi thiếu kết quả hoặc thiếu mức độ', () => {
		const health = makeProfile().health;
		if (!health) throw new Error('missing health');
		const none = { ...health.summary, riskLevel: 'NONE' as const };
		const [diseased, retake] = health.cases;
		expect(healthOverview({ ...health, summary: { ...none, totalCases: 0 }, cases: [] })).toEqual({
			title: 'Chưa có ca chẩn đoán nào',
			tone: 'neutral',
		});
		expect(healthOverview({ ...health, summary: none, cases: [retake] }).tone).toBe('neutral');
		expect(healthOverview({ ...health, summary: none, cases: [diseased] })).toEqual({
			title: 'Có dấu hiệu bệnh, chưa rõ mức độ',
			tone: 'warn',
		});
		expect(
			healthOverview({ ...health, summary: { ...health.summary, riskLevel: 'HIGH' } }).tone,
		).toBe('danger');
	});

	it('độ tin cậy chỉ lấy từ ca gần nhất và mức độ hiện tiếng Việt', async () => {
		const profile = makeProfile();
		if (!profile.health) throw new Error('missing health');
		const [diseased, retake] = profile.health.cases;
		profile.health.cases = [retake, diseased];
		openView('health');
		mockSuccess(profile);
		const { findByText, getByText, queryByText, queryByRole } = render(FarmProfileHarness);
		expect(await findByText('Ca trước đó')).toBeTruthy();
		expect(queryByRole('img', { name: /Độ tin cậy ca gần nhất/ })).toBeNull();
		expect(getByText(/Mức độ: Trung bình/)).toBeTruthy();
		expect(queryByText(/MEDIUM/)).toBeNull();
		expect(getByText('Chỉ hiển thị 2 ca mới nhất.')).toBeTruthy();
	});

	it('giờ hết cách ly theo giờ Việt Nam, không sớm hơn một ngày', () => {
		const data = safetyWindowToData(
			{ unitId: 'u', productKey: 'P', status: 'ACTIVE', safeFrom: '2026-12-26T22:30:00.000Z' },
			'Cải ngọt',
			new Date('2026-12-22T04:00:00.000Z'),
		);
		expect(data.safeAt).toBe('27/12/2026 05:30');
	});

	it('đọc "1.000" là một nghìn ở diện tích và số cây', () => {
		const farm = makeFarm();
		expect(
			buildProfilePatch(farm, { ...profileToForm(farm), areaM2: '1.000' }).payload?.areaM2,
		).toBe(1000);
		const unit = makeProfile().sites[0].units[0];
		expect(
			buildUnitPatch(unit, { ...unitToForm(unit), plantCount: '1.200' }).payload?.plantCount,
		).toBe(1200);
		const decimal = makeFarm({ areaM2: 1.125 });
		expect(buildProfilePatch(decimal, profileToForm(decimal)).payload).toBeNull();
	});

	it('hộ chưa có vườn bấm Khai báo sẽ mở trợ lý', async () => {
		mockSuccess(makeProfile({ farm: null, sites: [], care: [] }));
		const { findByRole } = render(FarmProfileHarness);
		await fireEvent.click(await findByRole('button', { name: 'Khai báo hồ sơ vườn' }));
		expect(goto).toHaveBeenCalledWith(`/voice?q=${encodeURIComponent('Khai báo hồ sơ vườn')}`);
	});

	it('mở trợ lý từ form để sửa vườn bằng giọng nói', async () => {
		openView('garden');
		mockSuccess();
		const { findByRole, getByRole } = render(FarmProfileHarness);
		await fireEvent.click(await findByRole('button', { name: 'Sửa hồ sơ vườn' }));
		await fireEvent.click(getByRole('button', { name: 'Nói để sửa' }));
		expect(goto).toHaveBeenCalledWith(`/voice?q=${encodeURIComponent('Tôi muốn sửa hồ sơ vườn')}`);
	});

	it('hiện quy mô đơn vị và chỉ tính cây đang canh tác là đang nuôi trồng', async () => {
		const profile = makeProfile();
		const unit = profile.sites[0].units[0];
		profile.sites[0].units.push({
			...unit,
			id: 'unit-2',
			speciesLabel: 'Cà chua',
			status: 'HARVESTED',
		});
		openView('garden');
		mockSuccess(profile);
		const { findByText, getByRole } = render(FarmProfileHarness);
		const growing = (await findByText('Đang nuôi trồng')).parentElement;
		expect(growing?.textContent).toContain('Cải ngọt');
		expect(growing?.textContent).not.toContain('Cà chua');
		const units = getByRole('list', { name: 'Cây/con đang có ở đây' });
		expect(units.textContent).toContain('10 m²');
		expect(units.textContent).toContain('20 cây');
		expect(units.textContent).toContain('Đã thu hoạch');
	});

	it('đánh dấu xong việc chỉ sau khi xác nhận', async () => {
		mockSuccess();
		apiMock.completeCareTask.mockResolvedValue({});
		const { findByRole } = render(FarmProfileHarness);
		await fireEvent.click(await findByRole('button', { name: 'Đã làm: Tưới sáng cho cải' }));
		expect(apiMock.completeCareTask).not.toHaveBeenCalled();
		await fireEvent.click(await findByRole('button', { name: 'Đã làm xong' }));
		await waitFor(() => expect(apiMock.completeCareTask).toHaveBeenCalledWith('task-1'));
		await waitFor(() => expect(apiMock.getFarmProfile).toHaveBeenCalledTimes(2));
	});

	it('lỗi tải hồ sơ vẫn vào được cài đặt và đăng xuất', async () => {
		apiMock.getFarmProfile.mockRejectedValue(new ApiError('X', 'Lỗi', 403));
		const { findByText, getByRole } = render(FarmProfileHarness);
		expect(await findByText('Chưa tải được hồ sơ sản xuất')).toBeTruthy();
		expect(getByRole('button', { name: 'Cài đặt' })).toBeTruthy();
		expect(getByRole('button', { name: 'Đăng xuất' })).toBeTruthy();
	});
});
