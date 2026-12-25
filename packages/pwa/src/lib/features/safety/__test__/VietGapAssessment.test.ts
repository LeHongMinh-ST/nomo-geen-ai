import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SafetyCheckResponse } from '#lib/kernel/api';
import * as KernelApi from '#lib/kernel/api';
import VietGapAssessment from '../components/VietGapAssessment.svelte';
import type { VietGapUnit } from '../types';

const apiMock = vi.hoisted(() => ({
	evaluateSafetyCheck: vi.fn(),
}));

vi.mock('#lib/kernel/api', async (importOriginal) => {
	const actual = await importOriginal<typeof KernelApi>();
	return { ...actual, api: apiMock };
});

const units: VietGapUnit[] = [
	{ id: 'unit-1', label: 'Cải ngọt', siteName: 'Luống Cải ngọt' },
	{ id: 'unit-2', label: 'Cà chua', siteName: 'Vườn cà chua' },
];

const fullResult: SafetyCheckResponse = {
	checkId: 'check-full-1',
	checkType: 'STANDARDS',
	verdict: 'A',
	dataCompleteness: 100,
	reasonCodes: ['STANDARDS_ALL_PASSED'],
	evidenceRefs: [{ type: 'STANDARDS_CRITERIA', key: 'VIETGAP_INTERNAL', version: 1 }],
	policyVersion: 'safety.mvp1.1',
	rulePackVersion: 'safety-rules.mvp1',
	disclaimer: 'Kết quả checklist nội bộ chỉ mang tính tham khảo, không phải chứng nhận.',
	criteriaKey: 'VIETGAP_INTERNAL',
	criteriaVersion: 1,
	checklist: [
		{
			key: 'PRODUCTION_SITE',
			title: 'Có hồ sơ khu vực sản xuất',
			description: 'Đơn vị sản xuất gắn với khu vực/trang trại đã ghi.',
			status: 'Đạt',
			reasonCodes: [],
			evidenceRefs: [
				{ type: 'SITE', id: 'site-1' },
				{ type: 'FARM', id: 'farm-1' },
			],
		},
		{
			key: 'JOURNAL',
			title: 'Có nhật ký sản xuất trong vụ',
			status: 'Đạt',
			reasonCodes: [],
			evidenceRefs: [{ type: 'EVENT_LOG', id: 'event-planting-1' }],
		},
		{
			key: 'INPUT_SAFETY',
			title: 'Vật tư hóa chất có kiểm tra an toàn',
			status: 'Đạt',
			reasonCodes: [],
			evidenceRefs: [
				{ type: 'EVENT_LOG', id: 'event-application-1' },
				{ type: 'SAFETY_CHECK', id: 'check-pre-action-1' },
			],
		},
		{
			key: 'HARVEST_WITHHOLD',
			title: 'Không còn thời gian cách ly hiệu lực',
			status: 'Đạt',
			reasonCodes: [],
			evidenceRefs: [{ type: 'SAFETY_CHECK', id: 'check-pre-action-1' }],
		},
	],
};

const incompleteResult: SafetyCheckResponse = {
	checkId: 'check-missing-1',
	checkType: 'STANDARDS',
	verdict: 'B',
	dataCompleteness: 44,
	reasonCodes: ['STANDARDS_DATA_INCOMPLETE'],
	evidenceRefs: [{ type: 'STANDARDS_CRITERIA', key: 'VIETGAP_INTERNAL', version: 1 }],
	policyVersion: 'safety.mvp1.1',
	rulePackVersion: 'safety-rules.mvp1',
	disclaimer: 'Kết quả checklist nội bộ chỉ mang tính tham khảo, không phải chứng nhận.',
	criteriaKey: 'VIETGAP_INTERNAL',
	criteriaVersion: 1,
	checklist: [
		{
			key: 'PRODUCTION_SITE',
			title: 'Có hồ sơ khu vực sản xuất',
			status: 'Đạt',
			reasonCodes: [],
			evidenceRefs: [
				{ type: 'SITE', id: 'site-1' },
				{ type: 'FARM', id: 'farm-1' },
			],
		},
		{
			key: 'JOURNAL',
			title: 'Có nhật ký sản xuất trong vụ',
			description: 'Có ít nhất một sự kiện nhật ký cho phạm vi đang kiểm tra.',
			status: 'Chưa đủ dữ liệu',
			reasonCodes: ['JOURNAL_EMPTY'],
			evidenceRefs: [],
		},
		{
			key: 'INPUT_SAFETY',
			title: 'Vật tư hóa chất có kiểm tra an toàn',
			description: 'Mọi lần bón/phun đã ghi đều có SafetyCheck tương ứng.',
			status: 'Chưa đủ dữ liệu',
			reasonCodes: ['NO_INPUT_APPLICATION'],
			evidenceRefs: [],
		},
		{
			key: 'HARVEST_WITHHOLD',
			title: 'Không còn thời gian cách ly hiệu lực',
			status: 'Thiếu',
			reasonCodes: ['ACTIVE_WITHHOLD_WINDOW'],
			evidenceRefs: [
				{ type: 'SAFETY_WINDOW', id: 'window-1', safeFrom: '2026-12-25T10:00:00.000Z' },
			],
		},
	],
};

describe('VietGapAssessment', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('chạy SafetyCheck STANDARDS cho unit đã chọn và render checklist, bằng chứng, version, completeness, disclaimer', async () => {
		apiMock.evaluateSafetyCheck.mockResolvedValue(fullResult);
		const { container, getByRole, getByText, getAllByText, queryByText, findByText } = render(
			VietGapAssessment,
			{
				props: { units },
			},
		);

		const runButton = getByRole('button', { name: 'Đánh giá VietGAP nội bộ' });
		await waitFor(() => expect(runButton.hasAttribute('disabled')).toBe(false));
		await fireEvent.click(runButton);

		await waitFor(() => {
			expect(apiMock.evaluateSafetyCheck).toHaveBeenCalledWith({
				checkType: 'STANDARDS',
				unitId: 'unit-1',
				criteriaKey: 'VIETGAP_INTERNAL',
			});
		});
		expect(await findByText('Tất cả tiêu chí đạt theo dữ liệu đã ghi')).toBeTruthy();
		expect(getByText('Có hồ sơ khu vực sản xuất')).toBeTruthy();
		expect(getByText('Có nhật ký sản xuất trong vụ')).toBeTruthy();
		expect(getByText('Vật tư hóa chất có kiểm tra an toàn')).toBeTruthy();
		expect(getByText('Không còn thời gian cách ly hiệu lực')).toBeTruthy();
		expect(getAllByText('Đạt').length).toBeGreaterThan(0);
		expect(getByText('Nhật ký: event-planting-1')).toBeTruthy();
		expect(getAllByText('Kiểm tra an toàn: check-pre-action-1').length).toBeGreaterThan(0);
		expect(queryByText(/VIETGAP_INTERNAL/)).toBeNull();
		expect(getByText('Bộ tiêu chí phiên bản 1')).toBeTruthy();
		expect(getByText('100%')).toBeTruthy();
		expect(getByText('Đạt tất cả tiêu chí')).toBeTruthy();
		expect(container.textContent).not.toMatch(/[A-Z]+_[A-Z]+|mvp1/);
		expect(getByText(/không phải chứng nhận VietGAP/)).toBeTruthy();
		expect(getByRole('button', { name: 'Chạy lại đánh giá' })).toBeTruthy();
	});

	it('thiếu dữ liệu: không kết luận đạt toàn bộ, hiện đúng trạng thái thiếu, gợi ý bổ sung và disclaimer', async () => {
		apiMock.evaluateSafetyCheck.mockResolvedValue(incompleteResult);
		const { getByRole, getByText, getAllByText, queryByText, findByText } = render(
			VietGapAssessment,
			{ props: { units } },
		);

		const runButton = getByRole('button', { name: 'Đánh giá VietGAP nội bộ' });
		await waitFor(() => expect(runButton.hasAttribute('disabled')).toBe(false));
		await fireEvent.click(runButton);

		expect(await findByText('Còn tiêu chí thiếu — chưa kết luận đạt')).toBeTruthy();
		expect(queryByText('Tất cả tiêu chí đạt theo dữ liệu đã ghi')).toBeNull();
		expect(getAllByText('Chưa đủ dữ liệu').length).toBeGreaterThan(0);
		expect(getByText('Thiếu')).toBeTruthy();
		expect(getByText('Nhật ký chưa có hoạt động nào')).toBeTruthy();
		expect(getByText(/Gợi ý bổ sung: Ghi ít nhất một hoạt động vào nhật ký/)).toBeTruthy();
		expect(getByText(/cửa sổ cách ly còn hiệu lực/)).toBeTruthy();
		expect(getAllByText('Chưa có nguồn dẫn chứng.').length).toBeGreaterThan(0);
		expect(getByText(/safeFrom|an toàn từ/)).toBeTruthy();
		expect(getByText(/không phải chứng nhận VietGAP/)).toBeTruthy();
	});

	it('hiển thị loading, lỗi và thử lại', async () => {
		const { promise: pending, resolve: resolveCheck } =
			Promise.withResolvers<SafetyCheckResponse>();
		apiMock.evaluateSafetyCheck
			.mockRejectedValueOnce(new KernelApi.ApiError('NETWORK_ERROR', 'Mất kết nối máy chủ.', 0))
			.mockReturnValueOnce(pending);
		const { getByRole, getByText, findByText } = render(VietGapAssessment, {
			props: { units },
		});

		const runButton = getByRole('button', { name: 'Đánh giá VietGAP nội bộ' });
		await waitFor(() => expect(runButton.hasAttribute('disabled')).toBe(false));
		await fireEvent.click(runButton);

		expect(await findByText('Chưa đánh giá được VietGAP nội bộ')).toBeTruthy();
		expect(getByText('Mất kết nối máy chủ.')).toBeTruthy();
		const retry = getByRole('button', { name: 'Thử lại' });
		await fireEvent.click(retry);
		expect(await findByText('Đang chạy đánh giá VietGAP nội bộ…')).toBeTruthy();
		expect(apiMock.evaluateSafetyCheck).toHaveBeenCalledTimes(2);

		resolveCheck(fullResult);
		expect(await findByText('Tất cả tiêu chí đạt theo dữ liệu đã ghi')).toBeTruthy();
	});

	it('rỗng khi hộ chưa có đơn vị sản xuất và giữ lịch sử ngắn trong phiên', async () => {
		const empty = render(VietGapAssessment, { props: { units: [] } });
		expect(empty.getByText('Chưa có đơn vị sản xuất để đánh giá')).toBeTruthy();
		expect(empty.queryByRole('button', { name: 'Đánh giá VietGAP nội bộ' })).toBeNull();
		empty.unmount();

		apiMock.evaluateSafetyCheck
			.mockResolvedValueOnce(incompleteResult)
			.mockResolvedValueOnce(fullResult);
		const { getByRole, findByText, getByText } = render(VietGapAssessment, {
			props: { units },
		});

		const runButton = getByRole('button', { name: 'Đánh giá VietGAP nội bộ' });
		await waitFor(() => expect(runButton.hasAttribute('disabled')).toBe(false));
		await fireEvent.click(runButton);
		expect(await findByText('Còn tiêu chí thiếu — chưa kết luận đạt')).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Chạy lại đánh giá' }));
		expect(await findByText('Tất cả tiêu chí đạt theo dữ liệu đã ghi')).toBeTruthy();
		expect(getByText('Các lần đánh giá gần đây trong phiên')).toBeTruthy();
		expect(apiMock.evaluateSafetyCheck).toHaveBeenCalledTimes(2);
	});
});
