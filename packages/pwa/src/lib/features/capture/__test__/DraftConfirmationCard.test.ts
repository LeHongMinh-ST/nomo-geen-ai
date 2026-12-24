import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import DraftConfirmationCard from '../components/DraftConfirmationCard.svelte';
import type { EntityDraft } from '../types';

const draft: EntityDraft = {
	draft_version: 4,
	bundle: [
		{
			entity_type: 'SITE',
			operation: 'create',
			payload: { type: 'luong', name: 'Luống cải ngọt 1', area_m2: 10, area_precision: 'approx' },
		},
		{
			entity_type: 'PRODUCTION_UNIT',
			operation: 'create',
			payload: {
				domain: 'CROP',
				species_id: 'cai_ngot',
				variety: null,
				start_date: '2026-12-15',
				planting_method: 'sowing',
			},
		},
		{
			entity_type: 'EVENT_LOG',
			operation: 'create',
			payload: { event_type: 'planting', date: '2026-12-15', time_precision: 'day' },
		},
	],
	field_provenance: [
		{
			path: 'bundle[0].payload.area_m2',
			value: 10,
			source: 'user_voice',
			raw: 'khoảng 10 mét vuông',
			status: 'approx',
		},
		{
			path: 'bundle[1].payload.species_id',
			value: 'cai_ngot',
			source: 'user_chip',
			status: 'confirmed',
		},
		{ path: 'bundle[1].payload.variety', value: null, source: 'user_skip', status: 'deferred' },
	],
	missing_required: [],
	missing_recommended: ['plant_count'],
	warnings: [],
	requires_confirmation: true,
	species_status: 'VERIFIED',
	schedule_preview: [{ label: 'Tưới nước', date: '16/12/2026 17:00' }],
};

describe('DraftConfirmationCard', () => {
	it('hiển thị các entity, giá trị ước tính, nguồn và lịch preview', () => {
		const { getByText, getAllByText } = render(DraftConfirmationCard, {
			props: { draft, contextLabel: 'Vườn nhà cô Lan (Uy Nỗ)' },
		});

		expect(getByText('Mình sẽ lưu')).toBeTruthy();
		expect(getByText('Nơi trồng')).toBeTruthy();
		expect(getAllByText(/Cây trồng/).length).toBeGreaterThan(0);
		expect(getByText('Nhật ký')).toBeTruthy();
		expect(getByText(/~10 m²/)).toBeTruthy();
		expect(getAllByText(/15\/12\/2026/).length).toBeGreaterThan(0);
		expect(getAllByText('~ Ước tính').length).toBeGreaterThan(0);
		expect(getByText('Đã chọn')).toBeTruthy();
		expect(getByText('Để sau')).toBeTruthy();
		expect(getByText('Tưới nước')).toBeTruthy();
	});

	it('giá trị không có nhãn nhìn thấy vẫn có nhãn cho trình đọc màn hình', () => {
		const { container } = render(DraftConfirmationCard, { props: { draft } });
		expect(container.textContent).toContain('Tên: Luống cải ngọt 1');
		expect(container.textContent).toContain('Diện tích: ~10 m²');
	});

	it('gọi onEdit theo đúng bundle index khi chạm một dòng', async () => {
		const onEdit = vi.fn();
		const { getByRole } = render(DraftConfirmationCard, {
			props: { draft, contextLabel: 'Vườn nhà cô Lan', onEdit },
		});

		await fireEvent.click(getByRole('button', { name: 'Sửa Cây trồng' }));
		expect(onEdit).toHaveBeenCalledWith(1);
	});

	it('nhóm lịch preview theo ngày Việt Nam và số việc', () => {
		const { getByText } = render(DraftConfirmationCard, {
			props: {
				draft: {
					...draft,
					bundle: [
						{
							entity_type: 'CARE_PLAN',
							operation: 'create',
							payload: { intent: 'request_care_plan' },
						},
					],
					schedule_preview: [
						{ label: 'Tưới nước', date: '2026-12-22', note: '07:00' },
						{ label: 'Kiểm tra sâu bệnh', date: '2026-12-22', note: '16:30' },
						{ label: 'Bón phân', date: '2026-12-25', note: '06:30' },
					],
				},
				contextLabel: 'Vườn nhà cô Lan',
			},
		});

		expect(getByText('3 việc')).toBeTruthy();
		expect(getByText('22/12/2026')).toBeTruthy();
		expect(getByText('25/12/2026')).toBeTruthy();
		expect(getByText('07:00')).toBeTruthy();
		expect(getByText('16:30')).toBeTruthy();
		expect(getByText('Tưới nước')).toBeTruthy();
		expect(getByText('Kiểm tra sâu bệnh')).toBeTruthy();
	});

	it('gọi onConfirm/onCancel và vô hiệu hóa nút khi đang lưu', async () => {
		const onConfirm = vi.fn();
		const onCancel = vi.fn();
		const { getByRole, rerender } = render(DraftConfirmationCard, {
			props: { draft, contextLabel: 'Vườn nhà cô Lan', onConfirm, onCancel },
		});

		await fireEvent.click(getByRole('button', { name: 'Đúng, lưu' }));
		await fireEvent.click(getByRole('button', { name: 'Hủy' }));
		expect(onConfirm).toHaveBeenCalledOnce();
		expect(onCancel).toHaveBeenCalledOnce();

		await rerender({ draft, contextLabel: 'Vườn nhà cô Lan', loading: true });
		const saving = getByRole('button', { name: 'Đang lưu…' });
		expect(saving.hasAttribute('disabled')).toBe(true);
	});

	it('cảnh báo loài chưa xác minh, lỗi lưu và lịch trống', () => {
		const { getByText } = render(DraftConfirmationCard, {
			props: {
				draft: {
					...draft,
					species_status: 'UNVERIFIED',
					schedule_preview: [],
					missing_required: ['species_id'],
					warnings: ['Thiếu thông tin giống'],
				},
				contextLabel: 'Vườn nhà cô Lan',
				error: 'Mất kết nối khi lưu',
			},
		});

		expect(getByText('Loài chưa được xác minh')).toBeTruthy();
		expect(getByText('Chưa thể lưu')).toBeTruthy();
		expect(getByText('Mất kết nối khi lưu')).toBeTruthy();
		expect(getByText('Còn thiếu thông tin bắt buộc')).toBeTruthy();
		expect(getByText('? Loài')).toBeTruthy();
		expect(getByText('Chưa có quy trình phù hợp cho loài/vùng này')).toBeTruthy();
	});

	it('dời lịch: hiện ngày cũ/ngày mới, không báo thiếu quy trình chăm sóc', () => {
		const { getByText, queryByText } = render(DraftConfirmationCard, {
			props: {
				draft: {
					...draft,
					schedule_preview: [],
					bundle: [
						{
							operation: 'update',
							entity_type: 'CARE_PLAN',
							payload: {
								intent: 'reschedule_care_task',
								title: 'Tưới nước',
								currentDueDate: '2026-12-22',
								dueDate: '2026-12-23',
							},
						},
					],
				},
				contextLabel: 'Vườn nhà cô Lan',
			},
		});

		expect(getByText('Dời lịch chăm sóc')).toBeTruthy();
		expect(getByText('22/12/2026')).toBeTruthy();
		expect(getByText('23/12/2026')).toBeTruthy();
		expect(queryByText('Chưa có quy trình phù hợp cho loài/vùng này')).toBeNull();
	});

	it('hiển thị lỗi validation theo slot trên đúng dòng entity', () => {
		const { getByText } = render(DraftConfirmationCard, {
			props: {
				draft,
				contextLabel: 'Vườn nhà cô Lan',
				slotErrors: [
					{
						slot_code: 'species_id',
						path: 'bundle[1].payload.species_id',
						message: 'Loài không nằm trong danh mục đã duyệt',
					},
				],
			},
		});

		expect(getByText('Loài: Loài không nằm trong danh mục đã duyệt')).toBeTruthy();
	});

	it('hiển thị nhiều lỗi theo từng trường và khớp lỗi chỉ có field', () => {
		const { getByText } = render(DraftConfirmationCard, {
			props: {
				draft: {
					...draft,
					bundle: [
						{
							entity_type: 'HOUSEHOLD_PROFILE',
							operation: 'update',
							payload: { displayName: 'Lan', goals: ['market_sale'], sensitiveGroups: [] },
						},
					],
				},
				contextLabel: 'Hồ sơ hộ',
				slotErrors: [
					{ slot_code: 'goals', message: 'Mục tiêu không hợp lệ' },
					{
						slot_code: 'sensitiveGroups',
						path: 'bundle[0].payload.sensitiveGroups',
						message: 'Nhóm cần chú ý không hợp lệ',
					},
				],
			},
		});

		expect(getByText('Mục tiêu: Mục tiêu không hợp lệ')).toBeTruthy();
		expect(getByText('Nhóm cần chú ý: Nhóm cần chú ý không hợp lệ')).toBeTruthy();
	});

	it('hiển thị nút Nghe đọc có aria-label và ẩn khi không hỗ trợ', async () => {
		const onReadAloud = vi.fn();
		const { getByRole, rerender, queryByRole } = render(DraftConfirmationCard, {
			props: {
				draft,
				contextLabel: 'Vườn nhà cô Lan',
				onReadAloud,
			},
		});
		const button = getByRole('button', { name: 'Nghe đọc thẻ xác nhận' });
		expect(button.hasAttribute('aria-pressed')).toBe(true);
		await fireEvent.click(button);
		expect(onReadAloud).toHaveBeenCalledOnce();

		await rerender({ draft, contextLabel: 'Vườn nhà cô Lan', onReadAloud });
		expect(getByRole('button', { name: 'Nghe đọc thẻ xác nhận' })).toBeTruthy();

		await rerender({ draft, contextLabel: 'Vườn nhà cô Lan', onReadAloud: undefined });
		expect(queryByRole('button', { name: 'Nghe đọc thẻ xác nhận' })).toBeNull();
	});

	it('khóa lưu và cho tải lại khi bản nháp stale', async () => {
		const onReload = vi.fn();
		const onConfirm = vi.fn();
		const { getByText, getByRole } = render(DraftConfirmationCard, {
			props: {
				draft,
				contextLabel: 'Vườn nhà cô Lan',
				stale: true,
				onReload,
				onConfirm,
			},
		});

		expect(getByText('Bản nháp đã thay đổi ở nơi khác')).toBeTruthy();
		const confirm = getByRole('button', { name: 'Đúng, lưu' });
		expect(confirm.hasAttribute('disabled')).toBe(true);
		await fireEvent.click(confirm);
		expect(onConfirm).not.toHaveBeenCalled();
		await fireEvent.click(getByRole('button', { name: 'Xem bản mới nhất' }));
		expect(onReload).toHaveBeenCalledOnce();
	});
});
