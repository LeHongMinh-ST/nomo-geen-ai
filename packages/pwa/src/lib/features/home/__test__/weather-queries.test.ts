import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as KernelApi from '#lib/kernel/api';

const apiMock = vi.hoisted(() => ({
	currentWeather: vi.fn(),
}));

vi.mock('#lib/kernel/api', async (importOriginal) => {
	const actual = await importOriginal<typeof KernelApi>();
	return { ...actual, api: { ...actual.api, ...apiMock } };
});

import { homeQueryKeys, weatherPositionQueryOptions, weatherQueryOptions } from '../queries';
import {
	currentWeatherPosition,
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

	it('returns a rounded position from browser geolocation', async () => {
		const getCurrentPosition = vi.fn(
			(success: (position: { coords: { latitude: number; longitude: number } }) => void) => {
				success({ coords: { latitude: 10.7769, longitude: 106.7009 } });
			},
		);
		setGeolocation({ getCurrentPosition });

		await expect(currentWeatherPosition()).resolves.toEqual({ latitude: 10.78, longitude: 106.7 });
		expect(getCurrentPosition).toHaveBeenCalledWith(
			expect.any(Function),
			expect.any(Function),
			expect.objectContaining({ timeout: 4_000, maximumAge: 10 * 60_000 }),
		);
	});

	it('falls back with null when permission is denied or unsupported', async () => {
		setGeolocation({
			getCurrentPosition: vi.fn((_success, failure: (error: unknown) => void) => {
				failure(new Error('denied'));
			}),
		});
		await expect(currentWeatherPosition()).resolves.toBeNull();

		Reflect.deleteProperty(navigator, 'geolocation');
		await expect(currentWeatherPosition()).resolves.toBeNull();
	});
});

describe('weather query options', () => {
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

	it('caches the device position lookup for ten minutes and tolerates failure', () => {
		const options = weatherPositionQueryOptions();
		expect(options.queryKey).toEqual(homeQueryKeys.weatherPosition());
		expect(options.staleTime).toBe(10 * 60_000);
		expect(options.retry).toBe(false);
	});
});
