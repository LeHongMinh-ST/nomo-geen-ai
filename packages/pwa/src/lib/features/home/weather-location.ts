/** Rounded position used for a weather lookup (about 1 km cell). */
export interface WeatherPosition {
	latitude: number;
	longitude: number;
}

export type WeatherGeoFailure = 'unsupported' | 'denied' | 'timeout' | 'unavailable';

export type WeatherPositionSource = 'device' | 'cached';

export interface WeatherPositionState {
	position: WeatherPosition | null;
	source: WeatherPositionSource | null;
	failure: WeatherGeoFailure | null;
}

interface CachedWeatherPosition extends WeatherPosition {
	savedAt: number;
}

export const WEATHER_POSITION_DECIMALS = 2;
export const WEATHER_POSITION_STALE_MS = 10 * 60_000;
export const CACHED_WEATHER_POSITION_MAX_AGE_MS = 2 * 60 * 60_000;

const WEATHER_POSITION_CACHE_KEY = 'nomogreen.weather-position-v1';
// Coarse weather cells (~1 km) do not need high-accuracy fixes, which are slow
// or fail indoors on phones.
const POSITION_TIMEOUT_MS = 5_000;
const POSITION_MAX_AGE_MS = 10 * 60_000;

export function roundWeatherCoordinate(value: number): number {
	const factor = 10 ** WEATHER_POSITION_DECIMALS;
	return Math.round(value * factor) / factor;
}

function isValidCoordinate(latitude: number, longitude: number): boolean {
	return (
		Number.isFinite(latitude) &&
		Number.isFinite(longitude) &&
		latitude >= -90 &&
		latitude <= 90 &&
		longitude >= -180 &&
		longitude <= 180
	);
}

/** Last saved phone position, rounded to two decimals and no older than maxAgeMs. */
export function readCachedWeatherPosition(
	maxAgeMs = CACHED_WEATHER_POSITION_MAX_AGE_MS,
): { position: WeatherPosition; savedAt: number } | null {
	if (typeof localStorage === 'undefined') return null;
	try {
		const raw = localStorage.getItem(WEATHER_POSITION_CACHE_KEY);
		if (!raw) return null;
		const parsed = JSON.parse(raw) as Partial<CachedWeatherPosition> | null;
		if (
			typeof parsed?.latitude !== 'number' ||
			typeof parsed.longitude !== 'number' ||
			typeof parsed.savedAt !== 'number' ||
			!isValidCoordinate(parsed.latitude, parsed.longitude)
		) {
			return null;
		}
		const age = Date.now() - parsed.savedAt;
		if (age < 0 || age > maxAgeMs) return null;
		return {
			position: {
				latitude: roundWeatherCoordinate(parsed.latitude),
				longitude: roundWeatherCoordinate(parsed.longitude),
			},
			savedAt: parsed.savedAt,
		};
	} catch {
		return null;
	}
}

function persistWeatherPosition(position: WeatherPosition): void {
	if (typeof localStorage === 'undefined') return;
	try {
		localStorage.setItem(
			WEATHER_POSITION_CACHE_KEY,
			JSON.stringify({ ...position, savedAt: Date.now() }),
		);
	} catch {
		// Storage blocked: weather still uses the position returned by the browser.
	}
}

function geoFailureOf(code: number): WeatherGeoFailure {
	if (code === 1) return 'denied';
	if (code === 3) return 'timeout';
	return 'unavailable';
}

function fallbackPositionState(failure: WeatherGeoFailure): WeatherPositionState {
	const cached = readCachedWeatherPosition();
	return {
		position: cached?.position ?? null,
		source: cached ? 'cached' : null,
		failure,
	};
}

/**
 * The phone's position for weather, rounded to two decimals. On failure, the
 * last saved position (up to two hours old) keeps weather on the device's
 * location; otherwise callers fall back to the declared household location.
 */
export function currentWeatherPosition(
	timeoutMs = POSITION_TIMEOUT_MS,
): Promise<WeatherPositionState> {
	if (
		typeof navigator === 'undefined' ||
		typeof navigator.geolocation?.getCurrentPosition !== 'function' ||
		(typeof window !== 'undefined' && window.isSecureContext === false)
	) {
		return Promise.resolve(fallbackPositionState('unsupported'));
	}
	const { promise, resolve } = Promise.withResolvers<WeatherPositionState>();
	try {
		navigator.geolocation.getCurrentPosition(
			(position) => {
				const latitude = roundWeatherCoordinate(position.coords.latitude);
				const longitude = roundWeatherCoordinate(position.coords.longitude);
				if (!isValidCoordinate(latitude, longitude)) {
					resolve(fallbackPositionState('unavailable'));
					return;
				}
				const weatherPosition = { latitude, longitude };
				persistWeatherPosition(weatherPosition);
				resolve({ position: weatherPosition, source: 'device', failure: null });
			},
			(error) => resolve(fallbackPositionState(geoFailureOf(error.code))),
			{
				enableHighAccuracy: false,
				timeout: timeoutMs,
				maximumAge: POSITION_MAX_AGE_MS,
			},
		);
	} catch {
		resolve(fallbackPositionState('unavailable'));
	}
	return promise;
}

const PLACE_NAME_CACHE_KEY = 'nomogreen.weather-place-v1';
const PLACE_NAME_URL = 'https://nominatim.openstreetmap.org/reverse';
const WARD_PREFIX = /^(Phường|Xã|Đặc khu|Thị trấn)\s/;

/** "Phường Đại Mỗ, Hà Nội" from an OpenStreetMap address, or null when it names no place. */
export function placeNameOf(body: unknown): string | null {
	const address = (body as { address?: Record<string, unknown> } | null)?.address;
	if (!address || typeof address !== 'object') return null;
	const text = (key: string) => (typeof address[key] === 'string' ? (address[key] as string) : '');
	const province = text('state') || text('city');
	const ward =
		Object.values(address).find(
			(value): value is string => typeof value === 'string' && WARD_PREFIX.test(value),
		) ??
		(text('suburb') || text('village') || text('town') || text('city'));
	const parts = [ward, province.replace(/^(Tỉnh|Thành phố)\s/, '')].filter(Boolean);
	return [...new Set(parts)].join(', ') || null;
}

/** Saved name of this ~1 km cell, so reopening the app does not look it up again. */
export function readCachedPlaceName(position: WeatherPosition): string | null {
	try {
		const saved = JSON.parse(localStorage.getItem(PLACE_NAME_CACHE_KEY) ?? 'null') as
			| (WeatherPosition & { name?: unknown })
			| null;
		return saved?.latitude === position.latitude &&
			saved.longitude === position.longitude &&
			typeof saved.name === 'string'
			? saved.name
			: null;
	} catch {
		return null;
	}
}

/** Ward and province at a position; only the rounded (~1 km) point leaves the phone. */
export async function fetchPlaceName(
	position: WeatherPosition,
	signal?: AbortSignal,
): Promise<string | null> {
	const query = new URLSearchParams({
		format: 'jsonv2',
		zoom: '14',
		'accept-language': 'vi',
		lat: String(roundWeatherCoordinate(position.latitude)),
		lon: String(roundWeatherCoordinate(position.longitude)),
	});
	const response = await fetch(`${PLACE_NAME_URL}?${query}`, { signal });
	if (!response.ok) throw new Error(`place name ${response.status}`);
	const name = placeNameOf(await response.json());
	if (name) {
		try {
			localStorage.setItem(PLACE_NAME_CACHE_KEY, JSON.stringify({ ...position, name }));
		} catch {
			// Storage blocked: the name is looked up again next time.
		}
	}
	return name;
}
