import type { SetupProfile } from './types';

/** Mock profile matching the Page 2 mock; replaced once real household data exists. */
export const defaultSetupProfile: SetupProfile = {
	location: { place: 'Xã Uy Nỗ, Đông Anh', city: 'Hà Nội' },
	areaLabel: 'Vườn rau khoảng 1/3 sào',
	crops: ['Cải ngọt', 'Cà chua', 'Bắp cải'],
	animals: [{ name: 'Gà', label: 'Gà ta · 30 con', count: 30, detail: 'Nuôi thả vườn' }],
	ponds: [{ name: 'Ao cá', detail: 'Chưa rõ diện tích, hỏi sau' }],
};

let profileSnapshot: SetupProfile = defaultSetupProfile;

export function getSetupProfile(): SetupProfile {
	return profileSnapshot;
}

export function saveSetupProfile(profile: SetupProfile): void {
	profileSnapshot = profile;
}

export function resetSetupProfile(): void {
	profileSnapshot = defaultSetupProfile;
}
