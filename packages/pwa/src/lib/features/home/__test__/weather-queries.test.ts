import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as KernelApi from '#lib/kernel/api';

const apiMock = vi.hoisted(() => ({
	currentWeather: vi.fn(),
}));

vi.mock('#lib/kernel/api', async (importOriginal) => {
	const actual = await importOriginal<typeof KernelApi>();
	return { ...actual, api: { ...actual.api, ...apiMock } };
});

import {
	homeQueryKeys,
	weatherPositionQueryOptions,
	weatherQueryLocation,
	weatherQueryOptions,
} from '../queries';
import {
	currentWeatherPosition,
	fetchPlaceName,
	placeNameOf,
	readCachedPlaceName,
	readCachedWeatherPosition,
	roundWeatherCoordinate,
	type WeatherPosition,
} from '../weather-location';

const geolocationDescriptor = Object.getOwnPropertyDescriptor(navigator, 'geolocation');

function setGeolocation(value: unknown): void {
	Object.defineProperty(navigator, 'geolocation', {
		configurable: true,
		value,
	});
}

afterEach(() => {
	vi.clearAllMocks();
	window.localStorage.clear();
	if (geolocationDescriptor) {
		Object.defineProperty(navigator, 'geolocation', geolocationDescriptor);
	} else {
		Reflect.deleteProperty(navigator, 'geolocation');
	}
});

describe('weather position lookup', () => {
	it('rounds coordinates to two decimals', () => {
		expect(roundWeatherCoordinate(21.028511)).toBe(21.03);
		expect(roundWeatherCoordinate(105.804817)).toBe(105.8);
	});

	it('returns, rounds and saves a device position', async () => {
		const getCurrentPosition = vi.fn(
			(success: (position: { coords: { latitude: number; longitude: number } }) => void) => {
				success({ coords: { latitude: 10.7769, longitude: 106.7009 } });
			},
		);
		setGeolocation({ getCurrentPosition });

		await expect(currentWeatherPosition()).resolves.toEqual({
			position: { latitude: 10.78, longitude: 106.7 },
			source: 'device',
			failure: null,
		});
		expect(getCurrentPosition).toHaveBeenCalledWith(
			expect.any(Function),
			expect.any(Function),
			expect.objectContaining({
				enableHighAccuracy: false,
				timeout: 5_000,
				maximumAge: 10 * 60_000,
			}),
		);
		expect(readCachedWeatherPosition()?.position).toEqual({ latitude: 10.78, longitude: 106.7 });
	});

	it('reports why GPS failed and falls back to the last saved position', async () => {
		setGeolocation({
			getCurrentPosition: vi.fn((success: (position: unknown) => void) => {
				success({ coords: { latitude: 10.7769, longitude: 106.7009 } });
			}),
		});
		await currentWeatherPosition();

		setGeolocation({
			getCurrentPosition: vi.fn((_success, failure: (error: { code: number }) => void) => {
				failure({ code: 1 });
			}),
		});
		await expect(currentWeatherPosition()).resolves.toEqual({
			position: { latitude: 10.78, longitude: 106.7 },
			source: 'cached',
			failure: 'denied',
		});

		window.localStorage.clear();
		await expect(currentWeatherPosition()).resolves.toEqual({
			position: null,
			source: null,
			failure: 'denied',
		});

		Reflect.deleteProperty(navigator, 'geolocation');
		await expect(currentWeatherPosition()).resolves.toEqual({
			position: null,
			source: null,
			failure: 'unsupported',
		});
	});
});

describe('place name lookup', () => {
	it('names the ward and province from an OpenStreetMap address', () => {
		expect(
			placeNameOf({
				address: {
					neighbourhood: 'Khu phố 17',
					suburb: 'Phường Bến Thành',
					city: 'Thành phố Hồ Chí Minh',
				},
			}),
		).toBe('Phường Bến Thành, Hồ Chí Minh');
		expect(
			placeNameOf({
				address: { suburb: 'Hàm Rồng', city: 'Phường Sa Pa', state: 'Tỉnh Lào Cai' },
			}),
		).toBe('Phường Sa Pa, Lào Cai');
		expect(placeNameOf({ address: { city: 'Đà Lạt', state: 'Tỉnh Lâm Đồng' } })).toBe(
			'Đà Lạt, Lâm Đồng',
		);
		expect(placeNameOf({ error: 'Unable to geocode' })).toBeNull();
		expect(placeNameOf(null)).toBeNull();
	});

	it('sends only the rounded point and remembers the name for that cell', async () => {
		const fetchMock = vi
			.spyOn(globalThis, 'fetch')
			.mockResolvedValue(Response.json({ address: { suburb: 'Phường Đại Mỗ', city: 'Hà Nội' } }));
		const position = { latitude: 20.99, longitude: 105.78 };
		await expect(fetchPlaceName(position)).resolves.toBe('Phường Đại Mỗ, Hà Nội');
		const url = new URL(String(fetchMock.mock.calls[0]?.[0]));
		expect([url.searchParams.get('lat'), url.searchParams.get('lon')]).toEqual(['20.99', '105.78']);
		expect(readCachedPlaceName(position)).toBe('Phường Đại Mỗ, Hà Nội');
		expect(readCachedPlaceName({ latitude: 21.03, longitude: 105.85 })).toBeNull();
		fetchMock.mockRestore();
	});
});

describe('weather query options', () => {
	it('returns a location immediately while GPS is still resolving', () => {
		const household = { provinceCode: '01', communeCode: '00004' };
		expect(weatherQueryLocation(household, undefined)).toEqual(household);
		expect(
			weatherQueryLocation(household, { position: null, source: null, failure: null }),
		).toEqual(household);
		expect(
			weatherQueryLocation(household, {
				position: { latitude: 21.03, longitude: 105.8 },
				source: 'device',
				failure: null,
			}),
		).toEqual({
			latitude: 21.03,
			longitude: 105.8,
			provinceCode: '01',
			communeCode: '00004',
		});
		expect(weatherQueryLocation(null, undefined)).toBeNull();
	});
	it('keys the cache by rounded device position and requests that location', async () => {
		const location = {
			latitude: 10.78,
			longitude: 106.7,
			provinceCode: '79',
			communeCode: '26743',
		} satisfies WeatherPosition & { provinceCode: string; communeCode: string };
		const options = weatherQueryOptions('hh-a', location);
		expect(options.queryKey).toEqual(homeQueryKeys.weather('hh-a', location));
		expect(options.queryKey).not.toEqual(homeQueryKeys.weather('hh-a'));
		expect(options.staleTime).toBe(15 * 60_000);
		expect(options.refetchInterval).toBe(60 * 60_000);

		apiMock.currentWeather.mockResolvedValue({
			available: false,
			location: { provinceCode: '79', communeCode: '26743' },
			alerts: [],
		});
		expect(typeof options.queryFn).toBe('function');
		if (typeof options.queryFn === 'function') {
			await options.queryFn({} as never);
		}
		expect(apiMock.currentWeather).toHaveBeenCalledWith({
			latitude: 10.78,
			longitude: 106.7,
			provinceCode: '79',
			communeCode: '26743',
		});
	});

	it('uses the declared location when device position is unavailable', async () => {
		const options = weatherQueryOptions('hh-a', {
			provinceCode: '01',
			communeCode: '00004',
		});
		expect(options.queryKey).toEqual(['weather', 'hh-a', 'current', 'region:01:00004']);
		apiMock.currentWeather.mockResolvedValue({
			available: false,
			location: { provinceCode: '01', communeCode: '00004' },
			alerts: [],
		});
		expect(typeof options.queryFn).toBe('function');
		if (typeof options.queryFn === 'function') {
			await options.queryFn({} as never);
		}
		expect(apiMock.currentWeather).toHaveBeenCalledWith({
			provinceCode: '01',
			communeCode: '00004',
		});
	});

	it('caches the device position lookup for ten minutes and reuses the saved point', async () => {
		window.localStorage.clear();
		setGeolocation({
			getCurrentPosition: vi.fn((success: (position: unknown) => void) => {
				success({ coords: { latitude: 21.0285, longitude: 105.8048 } });
			}),
		});
		await currentWeatherPosition();

		const options = weatherPositionQueryOptions();
		expect(options.queryKey).toEqual(homeQueryKeys.weatherPosition());
		expect(options.staleTime).toBe(10 * 60_000);
		expect(options.retry).toBe(false);
		expect(options.initialData).toEqual({
			position: { latitude: 21.03, longitude: 105.8 },
			source: 'cached',
			failure: null,
		});
		expect(options.initialDataUpdatedAt).toBeTypeOf('number');
	});
});
