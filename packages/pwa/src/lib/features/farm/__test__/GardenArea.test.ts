import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import type { FarmProfileFarm, FarmProfileSite } from '#lib/kernel/api';
import GardenProfileSection from '../components/GardenProfileSection.svelte';
import SiteChips from '../components/SiteChips.svelte';
import { unitAgeDays } from '../profile-model';

const now = new Date('2026-12-22T01:00:00.000Z');

const farm = {
	id: 'farm-1',
	displayName: 'Vườn nhà',
	status: 'ACTIVE',
	areaM2: 50,
	profileProvenance: [],
} as unknown as FarmProfileFarm;

const site = {
	id: 'site-1',
	name: 'Luống Cải ngọt',
	type: 'LUONG',
	areaM2: 20,
	areaPrecision: 'APPROX',
	status: 'ACTIVE',
	units: [
		{
			id: 'unit-1',
			domain: 'CROP',
			speciesLabel: 'Cải ngọt',
			variety: 'F1',
			startDate: '2026-12-15T00:00:00.000Z',
			areaM2: 20,
			plantCount: 100,
			status: 'ACTIVE',
		},
	],
} as unknown as FarmProfileSite;

const summary = (allocatedM2: number) => ({
	gardenM2: 50,
	allocatedM2,
	remainingM2: 50 - allocatedM2,
	sitesWithoutArea: 1,
});

describe('garden area on the farm profile', () => {
	it('shows what is used, what is left and the details of the crop', () => {
		render(GardenProfileSection, { farm, sites: [site], areaSummary: summary(20), now });
		expect(screen.getByText('20 m² · 1 nơi chưa có diện tích')).toBeTruthy();
		expect(screen.getByText('Còn lại chưa chia')).toBeTruthy();
		expect(screen.getByText('30 m²')).toBeTruthy();
		for (const text of ['Giống F1', '100 cây', 'Trồng được 7 ngày']) {
			expect(screen.getByText(text)).toBeTruthy();
		}
	});

	it('marks an estimated area on the button of the place', () => {
		render(SiteChips, { sites: [site], selectedId: 'site-1', onSelect: () => {} });
		expect(screen.getByText('· ~20 m²')).toBeTruthy();
	});

	it('warns when the places are larger than the garden', () => {
		render(GardenProfileSection, { farm, sites: [site], areaSummary: summary(60), now });
		expect(screen.getByText('Vượt diện tích vườn')).toBeTruthy();
		expect(screen.getByText('10 m²')).toBeTruthy();
		expect(screen.getByText(/lớn hơn diện tích vườn/)).toBeTruthy();
	});

	it('still renders a profile cached before the totals existed', () => {
		render(GardenProfileSection, { farm, sites: [site], now });
		expect(screen.queryByText('Đã chia nơi trồng, nuôi')).toBeNull();
	});

	it('counts age in Vietnam days with the start as day 0', () => {
		const now = new Date('2026-12-21T18:00:00.000Z'); // 01:00 on the 22nd
		expect(unitAgeDays('2026-12-22T00:00:00.000Z', now)).toBe(0);
		expect(unitAgeDays('2026-12-15T00:00:00.000Z', now)).toBe(7);
		expect(unitAgeDays('sai', now)).toBeNull();
	});
});
