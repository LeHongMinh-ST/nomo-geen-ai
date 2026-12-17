import { describe, expect, it } from 'vitest';
import type {
	NewsArticleDetail,
	NewsArticleSummary,
	WeatherCurrentResponse,
} from '#lib/kernel/api';
import {
	householdLocationLabel,
	newsCardFromApi,
	newsDetailViewModel,
	resolveLocationLabel,
	weatherViewModel,
} from '../model';

const weatherSeed: WeatherCurrentResponse = {
	available: true,
	location: { provinceCode: '01', communeCode: '00001' },
	snapshot: {
		snapshotId: 'snap-1',
		location: { provinceCode: '01', communeCode: '00001' },
		observedAt: '2026-12-17T00:00:00.000Z',
		validFrom: '2026-12-17T00:00:00.000Z',
		validUntil: '2026-12-17T06:00:00.000Z',
		current: {
			temperature_2m: 24.5,
			relative_humidity_2m: 78,
			precipitation: 0.2,
			wind_speed_10m: 6.1,
		},
		hourly: [],
		daily: [],
		source: 'seed-demo',
		fetchedAt: '2026-12-17T00:00:00.000Z',
	},
	alerts: [
		{
			alertId: 'alert-1',
			type: 'HEAVY_RAIN',
			severity: 'WARNING',
			title: 'Mưa lớn tại Hà Nội',
			message: 'Kiểm tra rãnh thoát nước.',
			validFrom: '2026-12-17T00:00:00.000Z',
			validTo: '2026-12-18T00:00:00.000Z',
			source: 'seed-demo',
			status: 'ACTIVE',
		},
	],
};

const article: NewsArticleSummary = {
	articleId: 'article-1',
	slug: 'du-bao-mua-lon-mien-bac',
	title: 'Dự báo mưa lớn tại miền Bắc',
	summary: 'Chuẩn bị thoát nước cho vườn rau.',
	coverMediaId: null,
	category: 'THOI_TIET',
	tags: ['mưa lớn'],
	regionCodes: ['01'],
	author: 'Biên tập NomoGreen',
	status: 'PUBLISHED',
	publishedAt: '2026-12-17T03:00:00.000Z',
	revision: 1,
	createdAt: '2026-12-17T03:00:00.000Z',
	updatedAt: '2026-12-17T03:00:00.000Z',
};

describe('home model', () => {
	it('maps household location codes to readable labels and falls back to codes', () => {
		expect(resolveLocationLabel('01', '00001')).toBe('Phúc Xá, Hà Nội');
		expect(householdLocationLabel({ provinceCode: '79', communeCode: '26734' })).toBe(
			'Bến Thành, Hồ Chí Minh',
		);
		expect(resolveLocationLabel('99', '99999')).toBe('99999, 99');
		expect(householdLocationLabel(null)).toBe('Địa bàn của hộ');
	});

	it('maps weather snapshot and alert from API without static forecast data', () => {
		const view = weatherViewModel(weatherSeed);
		expect(view.available).toBe(true);
		expect(view.temp).toBe('24.5°C');
		expect(view.locationLabel).toBe('Phúc Xá, Hà Nội');
		expect(view.summary).toContain('Độ ẩm 78%');
		expect(view.summary).toContain('Gió 6.1 km/h');
		expect(view.hasForecast).toBe(false);
		expect(view.metrics.map((item) => item.value)).toEqual(['78%', '6.1 km/h', '0.2 mm']);
		expect(view.primaryAlert?.title).toBe('Mưa lớn tại Hà Nội');
	});

	it('maps daily forecast rows when backend returns them', () => {
		const snapshot = weatherSeed.snapshot;
		if (!snapshot) throw new Error('missing seed snapshot');
		const view = weatherViewModel({
			...weatherSeed,
			snapshot: {
				...snapshot,
				daily: [
					{
						time: '2026-12-17',
						temperature_2m_max: 27,
						temperature_2m_min: 20,
						precipitation_sum: 4,
					},
					{
						time: '2026-12-18',
						temperature_2m_max: 19,
						temperature_2m_min: 15,
						precipitation_sum: 0,
					},
				],
			},
		});
		expect(view.hasForecast).toBe(true);
		expect(view.forecast).toHaveLength(2);
		expect(view.forecast[0]).toMatchObject({ temp: '27°/20°', kind: 'rain' });
		expect(view.forecast[1].kind).toBe('cold');
	});

	it('maps unavailable weather to an explicit empty view but keeps alerts', () => {
		const view = weatherViewModel({
			available: false,
			reason: 'WEATHER_UNAVAILABLE',
			location: { provinceCode: '01', communeCode: '00001' },
			alerts: weatherSeed.alerts,
		});
		expect(view.available).toBe(false);
		expect(view.temp).toBe('');
		expect(view.summary).toBe('Chưa cập nhật được thời tiết cho địa bàn này.');
		expect(view.primaryAlert?.title).toBe('Mưa lớn tại Hà Nội');
	});

	it('maps news list/detail API payloads (category, body blocks, sources)', () => {
		const now = new Date('2026-12-17T04:00:00.000Z');
		const card = newsCardFromApi(article, now);
		expect(card.title).toBe('Dự báo mưa lớn tại miền Bắc');
		expect(card.categoryLabel).toBe('Thời tiết');
		expect(card.timeLabel).toContain('Hôm nay');

		const detail: NewsArticleDetail = {
			...article,
			bodyBlocks: [
				{ type: 'paragraph', text: 'Nông hộ cần kiểm tra rãnh thoát nước.' },
				{ type: 'image', mediaId: 'media-1' },
				{ type: 'paragraph', text: 'Che phủ luống rau non.' },
			],
			sources: [{ title: 'Bản tin thời tiết', publisher: 'NomoGreen' }],
		};
		const view = newsDetailViewModel(detail, now);
		expect(view.paragraphs).toEqual([
			'Nông hộ cần kiểm tra rãnh thoát nước.',
			'Che phủ luống rau non.',
		]);
		expect(view.sources).toEqual(['Bản tin thời tiết — NomoGreen']);
		expect(view.categoryLabel).toBe('Thời tiết');
	});
});
