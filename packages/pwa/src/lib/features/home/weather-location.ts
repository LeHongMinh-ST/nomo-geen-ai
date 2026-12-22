/** Rounded position used for a weather lookup (about 1 km cell). */
export interface WeatherPosition {
	latitude: number;
	longitude: number;
}

export const WEATHER_POSITION_DECIMALS = 2;
const POSITION_TIMEOUT_MS = 4_000;
const POSITION_MAX_AGE_MS = 10 * 60_000;

export function roundWeatherCoordinate(value: number): number {
	const factor = 10 ** WEATHER_POSITION_DECIMALS;
	return Math.round(value * factor) / factor;
}

/**
 * The phone's position for weather, rounded to two decimals; null when the
 * browser has no geolocation, permission is denied, or the read times out.
 * Callers fall back to the declared household location.
 */
export function currentWeatherPosition(
	timeoutMs = POSITION_TIMEOUT_MS,
): Promise<WeatherPosition | null> {
	if (
		typeof navigator === 'undefined' ||
		typeof navigator.geolocation?.getCurrentPosition !== 'function'
	) {
		return Promise.resolve(null);
	}
	const { promise, resolve } = Promise.withResolvers<WeatherPosition | null>();
	try {
		navigator.geolocation.getCurrentPosition(
			(position) => {
				const latitude = position.coords.latitude;
				const longitude = position.coords.longitude;
				if (
					!Number.isFinite(latitude) ||
					!Number.isFinite(longitude) ||
					latitude < -90 ||
					latitude > 90 ||
					longitude < -180 ||
					longitude > 180
				) {
					resolve(null);
					return;
				}
				resolve({
					latitude: roundWeatherCoordinate(latitude),
					longitude: roundWeatherCoordinate(longitude),
				});
			},
			() => resolve(null),
			{
				enableHighAccuracy: false,
				timeout: timeoutMs,
				maximumAge: POSITION_MAX_AGE_MS,
			},
		);
	} catch {
		resolve(null);
	}
	return promise;
}
