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

		expect(getByText('Em sẽ lưu')).toBeTruthy();
		expect(getByText('Khu vực')).toBeTruthy();
		expect(getAllByText(/Cây trồng/).length).toBeGreaterThan(0);
		expect(getByText('Nhật ký')).toBeTruthy();
		expect(getByText(/~10 m²/)).toBeTruthy();
		expect(getAllByText(/15\/12\/2026/).length).toBeGreaterThan(0);
		expect(getAllByText('~ Ước tính').length).toBeGreaterThan(0);
		expect(getByText('Đã chọn')).toBeTruthy();
		expect(getByText('Để sau')).toBeTruthy();
		expect(getByText('Tưới nước')).toBeTruthy();
	});

	it('gọi onEdit theo đúng bundle index khi chạm một dòng', async () => {
		const onEdit = vi.fn();
		const { getByRole } = render(DraftConfirmationCard, {
			props: { draft, contextLabel: 'Vườn nhà cô Lan', onEdit },
		});

		await fireEvent.click(getByRole('button', { name: 'Sửa Cây trồng' }));
		expect(onEdit).toHaveBeenCalledWith(1);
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
