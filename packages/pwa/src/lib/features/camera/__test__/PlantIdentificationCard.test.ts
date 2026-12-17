import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import PlantIdentificationCard from '../components/PlantIdentificationCard.svelte';
import type { PlantIdentification } from '../types';

const plant: PlantIdentification = {
	speciesName: 'Cải ngọt',
	scientificName: 'Brassica rapa',
	confidence: 92,
	estimatedStage: 'Cây con · 8–12 ngày sau trồng',
	careNeeds: {
		water: 'Tưới sáng sớm hoặc chiều mát',
		light: 'Nắng 4–6 giờ mỗi ngày',
		fertilizer: 'Bón hữu cơ vi sinh sau 10 ngày',
	},
	regionWarning: 'Vụ Đông ở Đông Anh dễ mốc sương.',
};

describe('PlantIdentificationCard', () => {
	it('hiển thị loài, giai đoạn ước đoán, nhu cầu chăm sóc, cảnh báo vùng và CTA thêm vào trang trại', async () => {
		const onAddToFarm = vi.fn();
		const onRetake = vi.fn();
		const { getByText, getByRole } = render(PlantIdentificationCard, {
			props: { result: plant, onAddToFarm, onRetake },
		});

		expect(getByText('Cải ngọt')).toBeTruthy();
		expect(getByText('Brassica rapa')).toBeTruthy();
		expect(getByText('Tin cậy 92%')).toBeTruthy();
		expect(getByText('Cây con · 8–12 ngày sau trồng')).toBeTruthy();
		expect(getByText('Tưới sáng sớm hoặc chiều mát')).toBeTruthy();
		expect(getByText('Nắng 4–6 giờ mỗi ngày')).toBeTruthy();
		expect(getByText('Bón hữu cơ vi sinh sau 10 ngày')).toBeTruthy();
		expect(getByText('Cảnh báo vùng')).toBeTruthy();
		expect(getByText('Vụ Đông ở Đông Anh dễ mốc sương.')).toBeTruthy();
		expect(getByText(/chỉ mang tính tham khảo/)).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Thêm vào trang trại' }));
		expect(onAddToFarm).toHaveBeenCalledOnce();
		await fireEvent.click(getByRole('button', { name: 'Chụp lại ảnh' }));
		expect(onRetake).toHaveBeenCalledOnce();
	});

	it('đã thêm có hoàn tác; đang thêm khóa nút', async () => {
		const onUndoAdd = vi.fn();
		const { getByText, getByRole, queryByRole, rerender } = render(PlantIdentificationCard, {
			props: { result: plant, added: true, onUndoAdd, onAddToFarm: vi.fn() },
		});

		expect(getByText('Đã thêm vào trang trại')).toBeTruthy();
		expect(queryByRole('button', { name: 'Thêm vào trang trại' })).toBeNull();
		await fireEvent.click(getByRole('button', { name: 'Hoàn tác' }));
		expect(onUndoAdd).toHaveBeenCalledOnce();

		await rerender({ result: plant, adding: true, added: false, onAddToFarm: vi.fn() });
		const adding = getByRole('button', { name: 'Đang thêm…' });
		expect(adding.hasAttribute('disabled')).toBe(true);
	});

	it('có trạng thái loading, lỗi và rỗng', async () => {
		const { getByText, getByRole, rerender } = render(PlantIdentificationCard, {
			props: { loading: true },
		});
		expect(getByText('Đang nhận diện cây…')).toBeTruthy();
		expect(getByRole('status')).toBeTruthy();

		const onRetry = vi.fn();
		await rerender({ loading: false, error: 'Không gửi được ảnh', onRetry });
		expect(getByText('Không gửi được ảnh')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();

		const onRetake = vi.fn();
		await rerender({ error: undefined, result: null, onRetry: undefined, onRetake });
		expect(getByText('Chưa có kết quả nhận diện')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Chụp lại ảnh' }));
		expect(onRetake).toHaveBeenCalledOnce();
	});
});
