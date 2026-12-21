import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import LocationPicker from '../components/LocationPicker.svelte';
import OnboardingCarousel from '../components/OnboardingCarousel.svelte';
import PhoneLoginForm from '../components/PhoneLoginForm.svelte';
import ProductionTypeSelector from '../components/ProductionTypeSelector.svelte';
import SpeciesPicker from '../components/SpeciesPicker.svelte';
import StartChoiceCard from '../components/StartChoiceCard.svelte';
import { formatCoordinate, roundCoordinate } from '../geo';
import type { SpeciesOption } from '../types';

const provinceOptions = [
	{ value: 'hn', label: 'Hà Nội' },
	{ value: 'bn', label: 'Bắc Ninh' },
];
const communeOptions = [
	{ value: 'uy_no', label: 'Uy Nỗ' },
	{ value: 'dong_anh', label: 'Đông Anh' },
];
const species: SpeciesOption[] = [
	{ value: 'cai_ngot', label: 'Cải ngọt', description: 'Rau ăn lá', domain: 'crop' },
	{ value: 'ga_ta', label: 'Gà ta', description: 'Gia cầm', domain: 'herd' },
];

describe('geo helpers', () => {
	it('làm tròn tọa độ 2 chữ số thập phân và bỏ giá trị không hợp lệ', () => {
		expect(roundCoordinate(21.028511)).toBe(21.03);
		expect(roundCoordinate(105.804817)).toBe(105.8);
		expect(formatCoordinate(105.804817)).toBe('105.80');
		expect(roundCoordinate(null)).toBeNull();
		expect(formatCoordinate(Number.NaN)).toBe('');
	});
});

describe('OnboardingCarousel', () => {
	it('chuyển slide, chọn chấm và phát sự kiện skip/finish', async () => {
		const onchange = vi.fn();
		const onfinish = vi.fn();
		const onskip = vi.fn();
		const { getByRole, getByText } = render(OnboardingCarousel, {
			props: {
				slides: [
					{ title: 'Xin chào', description: 'Mô tả một' },
					{ title: 'An toàn', description: 'Mô tả hai' },
				],
				finishLabel: 'Hoàn tất',
				onchange,
				onfinish,
				onskip,
			},
		});
		expect(getByText('Xin chào')).toBeTruthy();
		expect(getByText('Trang 1/2')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Tiếp tục' }));
		expect(onchange).toHaveBeenCalledWith(1);
		expect(getByText('An toàn')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Hoàn tất' }));
		expect(onfinish).toHaveBeenCalledOnce();
		await fireEvent.click(getByRole('tab', { name: 'Trang 1/2' }));
		expect(getByText('Xin chào')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Bỏ qua' }));
		expect(onskip).toHaveBeenCalledOnce();
	});

	it('ẩn bỏ qua và vô hiệu hoàn tất khi thiếu callback', () => {
		const { queryByRole, getByRole } = render(OnboardingCarousel, {
			props: {
				slides: [{ title: 'Chỉ một', description: 'Mô tả một' }],
				finishLabel: 'Hoàn tất',
			},
		});
		expect(queryByRole('button', { name: 'Bỏ qua' })).toBeNull();
		expect(getByRole('button', { name: 'Hoàn tất' }).hasAttribute('disabled')).toBe(true);
	});
});

describe('PhoneLoginForm', () => {
	it('kiểm tra số điện thoại, gửi OTP, xác thực và gửi lại mã', async () => {
		const onRequestOtp = vi.fn();
		const onVerify = vi.fn();
		const onResend = vi.fn();
		const { getByRole, getByText, getByLabelText, rerender } = render(PhoneLoginForm, {
			props: { onRequestOtp, onVerify, onResend, cooldown: 0, cooldownSeconds: 0 },
		});
		await fireEvent.click(getByRole('button', { name: 'Nhận mã xác thực' }));
		expect(getByText('Vui lòng nhập số điện thoại.')).toBeTruthy();
		expect(onRequestOtp).not.toHaveBeenCalled();

		await fireEvent.input(getByLabelText('Số điện thoại'), { target: { value: '123' } });
		await fireEvent.click(getByRole('button', { name: 'Nhận mã xác thực' }));
		expect(getByText('Số điện thoại chưa hợp lệ (9–10 chữ số).')).toBeTruthy();
		expect(onRequestOtp).not.toHaveBeenCalled();

		await fireEvent.input(getByLabelText('Số điện thoại'), { target: { value: '912345678' } });
		await fireEvent.click(getByRole('button', { name: 'Nhận mã xác thực' }));
		expect(onRequestOtp).toHaveBeenCalledWith('912345678');
		expect(getByText(/Nhập 6 chữ số đã gửi tới số/)).toBeTruthy();

		const digits = [1, 2, 3, 4, 5].map((index) => getByLabelText(`Mã xác thực OTP ký tự ${index}`));
		for (const [index, digit] of digits.entries()) {
			await fireEvent.input(digit, { target: { value: String(index + 1) } });
		}
		await fireEvent.click(getByRole('button', { name: 'Xác nhận và đăng nhập' }));
		expect(getByText('Vui lòng nhập đủ 6 chữ số.')).toBeTruthy();
		expect(onVerify).not.toHaveBeenCalled();

		const sixth = getByLabelText('Mã xác thực OTP ký tự 6');
		await fireEvent.input(sixth, { target: { value: '6' } });
		expect(onVerify).toHaveBeenCalledWith('912345678', '123456');

		await fireEvent.click(getByRole('button', { name: 'Đổi số điện thoại' }));
		expect(getByRole('button', { name: 'Nhận mã xác thực' })).toBeTruthy();

		await rerender({ step: 'otp', phone: '912345678' });
		expect(getByText(/gửi tới số/)).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Gửi lại mã' }));
		expect(onResend).toHaveBeenCalledWith('912345678');
	});

	it('vô hiệu nút gửi OTP, xác nhận và gửi lại khi thiếu callback', async () => {
		const { getByRole, rerender } = render(PhoneLoginForm, {
			props: { cooldown: 0, cooldownSeconds: 0 },
		});
		expect(getByRole('button', { name: 'Nhận mã xác thực' }).hasAttribute('disabled')).toBe(true);

		await rerender({ step: 'otp', phone: '912345678', cooldown: 0, cooldownSeconds: 0 });
		expect(getByRole('button', { name: 'Xác nhận và đăng nhập' }).hasAttribute('disabled')).toBe(
			true,
		);
		expect(getByRole('button', { name: 'Gửi lại mã' }).hasAttribute('disabled')).toBe(true);
	});

	it('hiển thị lỗi từ parent và disable khi disabled', async () => {
		const { getByText, getByRole } = render(PhoneLoginForm, {
			props: { error: 'Mạng lỗi', disabled: true },
		});
		expect(getByText('Mạng lỗi')).toBeTruthy();
		expect(getByRole('button', { name: 'Nhận mã xác thực' }).hasAttribute('disabled')).toBe(true);
	});
});

describe('StartChoiceCard', () => {
	it('phát lựa chọn và bỏ qua khi disabled', async () => {
		const onchoose = vi.fn();
		const { getByRole, rerender } = render(StartChoiceCard, {
			props: { choice: 'declare_farm', onchoose },
		});
		expect(getByRole('button', { name: /Khai báo trang trại/ })).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: /Khai báo trang trại/ }));
		expect(onchoose).toHaveBeenCalledWith('declare_farm');

		await rerender({ choice: 'use_now', disabled: true });
		await fireEvent.click(getByRole('button', { name: /Dùng ngay/ }));
		expect(onchoose).toHaveBeenCalledTimes(1);
	});

	it('vô hiệu khi thiếu onchoose', () => {
		const { getByRole } = render(StartChoiceCard, {
			props: { choice: 'use_now' },
		});
		expect(getByRole('button', { name: /Dùng ngay/ }).hasAttribute('disabled')).toBe(true);
	});
});

describe('LocationPicker', () => {
	it('chỉ chọn Tỉnh/Xã, đổi tỉnh xóa xã và làm tròn tọa độ GPS', async () => {
		const onProvinceChange = vi.fn();
		const onCommuneChange = vi.fn();
		const onRequestGps = vi.fn();
		const { getByRole, getByText, queryByText, rerender } = render(LocationPicker, {
			props: {
				provinces: provinceOptions,
				communes: communeOptions,
				communeValue: 'uy_no',
				onProvinceChange,
				onCommuneChange,
				onRequestGps,
			},
		});
		expect(getByText('Trang trại của bạn ở đâu?')).toBeTruthy();
		expect(queryByText(/Quận|Huyện/)).toBeNull();

		await fireEvent.click(getByRole('button', { name: /Tỉnh\/Thành phố/ }));
		await fireEvent.click(getByRole('option', { name: 'Hà Nội' }));
		expect(onProvinceChange).toHaveBeenCalledWith('hn');
		expect(onCommuneChange).toHaveBeenCalledWith('');

		await fireEvent.click(getByRole('button', { name: /Dùng vị trí hiện tại/ }));
		expect(onRequestGps).toHaveBeenCalledOnce();

		await rerender({
			provinceValue: 'hn',
			communeValue: 'uy_no',
			gpsState: 'granted',
			latitude: 21.028511,
			longitude: 105.804817,
			regionLabel: 'Đồng bằng Bắc Bộ',
		});
		expect(getByText('Tọa độ làm tròn: 21.03, 105.80')).toBeTruthy();
		expect(getByText(/Đồng bằng Bắc Bộ/)).toBeTruthy();

		await rerender({ gpsState: 'denied' });
		expect(getByText(/Chưa có quyền vị trí/)).toBeTruthy();
		expect(getByRole('button', { name: 'Thử lại vị trí' })).toBeTruthy();
	});

	it('chỉ hiện nút ghi đè vùng khi có callback', async () => {
		const onRegionOverride = vi.fn();
		const { getByRole, queryByRole, rerender } = render(LocationPicker, {
			props: {
				provinces: provinceOptions,
				communes: communeOptions,
				provinceValue: 'hn',
				communeValue: 'uy_no',
				regionLabel: 'Đồng bằng Bắc Bộ',
			},
		});
		expect(queryByRole('button', { name: 'Ghi đè vùng ở cấp xã' })).toBeNull();
		await rerender({
			provinces: provinceOptions,
			communes: communeOptions,
			provinceValue: 'hn',
			communeValue: 'uy_no',
			regionLabel: 'Đồng bằng Bắc Bộ',
			onRegionOverride,
		});
		await fireEvent.click(getByRole('button', { name: 'Ghi đè vùng ở cấp xã' }));
		expect(onRegionOverride).toHaveBeenCalledOnce();
	});
});

describe('ProductionTypeSelector & SpeciesPicker', () => {
	it('chọn nhiều loại hình và tự gợi ý chế độ VAC', async () => {
		const onchange = vi.fn();
		const { getByRole, getByText } = render(ProductionTypeSelector, {
			props: { onchange },
		});
		await fireEvent.click(getByRole('button', { name: /Chăn nuôi/ }));
		expect(onchange).toHaveBeenLastCalledWith(['livestock'], ['herd']);
		expect(getByText(/Chỉ chăn nuôi/)).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: /Ao, bể nuôi cá/ }));
		expect(getByText(/Mô hình VAC/)).toBeTruthy();
		expect(getByText('Ao, bể nuôi cá')).toBeTruthy();
	});

	it('lọc theo lĩnh vực, tìm kiếm, chọn chip và thêm tên khác', async () => {
		const onchange = vi.fn();
		const onAddCustom = vi.fn();
		const onCapture = vi.fn();
		const onSkip = vi.fn();
		const { getByRole, getByLabelText, queryByRole, getByText } = render(SpeciesPicker, {
			props: {
				options: species,
				domainFilter: 'crop',
				onchange,
				onAddCustom,
				onCapture,
				onSkip,
			},
		});
		expect(queryByRole('button', { name: 'Gà ta' })).toBeNull();
		await fireEvent.click(getByRole('button', { name: 'Cải ngọt' }));
		expect(onchange).toHaveBeenLastCalledWith(['cai_ngot'], [species[0]]);
		expect(getByText('Đã chọn 1 loại')).toBeTruthy();

		await fireEvent.input(getByLabelText('Tìm cây trồng, vật nuôi'), {
			target: { value: 'cà chua' },
		});
		expect(getByText('Chưa có gợi ý phù hợp. Bạn có thể nhập tên khác.')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thêm tên khác' }));
		expect(getByText('Vui lòng nhập tên cây hoặc con vật.')).toBeTruthy();
		await fireEvent.input(getByLabelText('Cây/con khác'), { target: { value: 'Cải rổ' } });
		await fireEvent.click(getByRole('button', { name: 'Thêm tên khác' }));
		expect(onAddCustom).toHaveBeenCalledWith('Cải rổ');

		await fireEvent.click(getByRole('button', { name: /Chụp ảnh để AI nhận diện/ }));
		expect(onCapture).toHaveBeenCalledOnce();
		await fireEvent.click(getByRole('button', { name: 'Để sau' }));
		expect(onSkip).toHaveBeenCalledOnce();
	});

	it('ẩn thêm tên khác, chụp ảnh, bỏ qua và thử lại khi thiếu callback', () => {
		const { queryByRole, queryByLabelText } = render(SpeciesPicker, {
			props: { options: species, error: 'Mất mạng' },
		});
		expect(queryByRole('button', { name: 'Thêm tên khác' })).toBeNull();
		expect(queryByLabelText('Cây/con khác')).toBeNull();
		expect(queryByRole('button', { name: 'Thử lại' })).toBeNull();
		expect(queryByRole('button', { name: /Chụp ảnh để AI nhận diện/ })).toBeNull();
		expect(queryByRole('button', { name: 'Để sau' })).toBeNull();
	});
});
