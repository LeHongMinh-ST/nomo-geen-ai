/**
 * GPS coordinates for onboarding are only stored rounded (BR-OB-02 / P9).
 * Rounding to 2 decimals keeps roughly a 1 km cell, enough for weather/region.
 */
export const COORDINATE_DECIMALS = 2;

export function roundCoordinate(value: number | null | undefined): number | null {
	if (value == null || !Number.isFinite(value)) return null;
	const factor = 10 ** COORDINATE_DECIMALS;
	return Math.round(value * factor) / factor;
}

export function formatCoordinate(value: number | null | undefined): string {
	const rounded = roundCoordinate(value);
	return rounded == null ? '' : rounded.toFixed(COORDINATE_DECIMALS);
}
