import { QueryClient } from '@tanstack/svelte-query';
import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authState } from '#lib/features/auth';
import type * as KernelApi from '#lib/kernel/api';
import type {
	HouseholdResponse,
	NewsArticleDetail,
	NewsArticleSummary,
	NotificationsResponse,
	WeatherCurrentResponse,
} from '#lib/kernel/api';
import HomeScreenHarness from './HomeScreenHarness.svelte';

const apiMock = vi.hoisted(() => ({
	getHousehold: vi.fn(),
	currentWeather: vi.fn(),
	listNews: vi.fn(),
	getNews: vi.fn(),
	listNotifications: vi.fn(),
	markNotificationRead: vi.fn(),
	markAllNotificationsRead: vi.fn(),
}));

vi.mock('#lib/kernel/api', async (importOriginal) => {
	const actual = await importOriginal<typeof KernelApi>();
	return { ...actual, api: apiMock };
});

const householdResponse: HouseholdResponse = {
	household: {
		id: 'hh-1',
		ownerAccountId: 'acc-1',
		displayName: 'Hộ Dữ Liệu Thật',
		provinceCode: '01',
		communeCode: '00001',
		textScale: 'normal',
		voiceEnabled: true,
		notifyWeather: true,
		notifyDiagnosis: true,
		notifyCapture: true,
		status: 'ACTIVE',
		createdAt: '2026-12-17T00:00:00.000Z',
		updatedAt: '2026-12-17T00:00:00.000Z',
	},
	consents: [],
};

const weatherResponse: WeatherCurrentResponse = {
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
			message: 'Kiểm tra rãnh thoát nước và che luống rau non.',
			validFrom: '2026-12-17T00:00:00.000Z',
			validTo: '2026-12-18T00:00:00.000Z',
			source: 'seed-demo',
			status: 'ACTIVE',
		},
	],
};

const newsArticle: NewsArticleSummary = {
	articleId: 'article-1',
	slug: 'du-bao-mua-lon-mien-bac',
	title: 'Dự báo mưa lớn tại miền Bắc',
	summary: 'Theo dõi dự báo mưa lớn và chuẩn bị thoát nước cho vườn rau.',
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

const newsDetail: NewsArticleDetail = {
	...newsArticle,
	bodyBlocks: [{ type: 'paragraph', text: 'Nông hộ cần kiểm tra rãnh thoát nước trước mưa lớn.' }],
	sources: [{ title: 'Bản tin thời tiết mẫu MVP', publisher: 'NomoGreen' }],
};

const notificationsResponse: NotificationsResponse = {
	items: [
		{
			notificationId: 'noti-1',
			category: 'WEATHER_ALERT',
			priority: 'HIGH',
			title: 'Cảnh báo mưa lớn',
			body: 'Che luống rau non.',
			payloadRefs: {},
			readAt: null,
			createdAt: '2026-12-17T01:00:00.000Z',
		},
	],
	unreadCount: 1,
};

function createTestClient(): QueryClient {
	return new QueryClient({
		defaultOptions: {
			queries: { retry: false, gcTime: 0 },
			mutations: { retry: false },
		},
	});
}

function mockSuccess(): void {
	apiMock.getHousehold.mockResolvedValue(householdResponse);
	apiMock.currentWeather.mockResolvedValue(weatherResponse);
	apiMock.listNews.mockResolvedValue([newsArticle]);
	apiMock.getNews.mockResolvedValue(newsDetail);
	apiMock.listNotifications.mockResolvedValue(notificationsResponse);
}

describe('HomeScreen server data', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		authState.session = {
			account: {
				accountId: 'acc-1',
				loginIdentifier: 'a@nomogreen.local',
				role: 'FARMER',
				status: 'ACTIVE',
			},
			household: {
				householdId: 'hh-1',
				displayName: 'Hộ Dữ Liệu Thật',
				provinceCode: '01',
				communeCode: '00001',
				textScale: 'normal',
				voiceEnabled: true,
				notifyWeather: true,
				notifyDiagnosis: true,
				notifyCapture: true,
			},
		};
	});

	it('renders loading states without breaking layout', async () => {
		const pending = new Promise<never>(() => {});
		apiMock.getHousehold.mockReturnValue(pending);
		apiMock.currentWeather.mockReturnValue(pending);
		apiMock.listNews.mockReturnValue(pending);
		apiMock.listNotifications.mockReturnValue(pending);

		const { getByRole, getByText } = render(HomeScreenHarness, {
			props: { client: createTestClient() },
		});

		expect(getByRole('status', { name: 'Đang tải thời tiết…' })).toBeTruthy();
		expect(getByRole('status', { name: 'Đang tải tin tức…' })).toBeTruthy();
		expect(getByText('Quét sâu bệnh')).toBeTruthy();
	});

	it('renders household, weather, alert, news and notification badge from API', async () => {
		mockSuccess();
		const { findByText, findAllByText, getByRole, queryByText } = render(HomeScreenHarness, {
			props: { client: createTestClient() },
		});

		expect(await findByText('Hộ Dữ Liệu Thật')).toBeTruthy();
		expect((await findAllByText('Phúc Xá, Hà Nội')).length).toBeGreaterThan(0);
		expect(await findByText('24.5°C')).toBeTruthy();
		expect(await findByText(/Mưa lớn tại Hà Nội/)).toBeTruthy();
		expect(await findByText('Dự báo mưa lớn tại miền Bắc')).toBeTruthy();
		expect(getByRole('button', { name: 'Thông báo, 1 tin mới' })).toBeTruthy();
		expect(queryByText('28°C')).toBeNull();
		expect(queryByText('Giá bắp cải chợ Đông Anh tăng trước Tết')).toBeNull();

		expect(apiMock.getHousehold).toHaveBeenCalledOnce();
		expect(apiMock.currentWeather).toHaveBeenCalledWith();
		expect(apiMock.listNews).toHaveBeenCalledWith({
			category: undefined,
			regionCode: '01',
			limit: 20,
		});
	});

	it('fetches GET /news/:slug when an article opens and shows its detail blocks', async () => {
		mockSuccess();
		const { findByText, findByRole } = render(HomeScreenHarness, {
			props: { client: createTestClient() },
		});

		await fireEvent.click(await findByText('Dự báo mưa lớn tại miền Bắc'));
		await waitFor(() => expect(apiMock.getNews).toHaveBeenCalledWith('du-bao-mua-lon-mien-bac'));
		expect(await findByText('Nông hộ cần kiểm tra rãnh thoát nước trước mưa lớn.')).toBeTruthy();
		expect(await findByText('Bản tin thời tiết mẫu MVP — NomoGreen')).toBeTruthy();
		await fireEvent.click(await findByRole('button', { name: 'Đóng' }));
	});

	it('refetches news with the backend category when a filter changes', async () => {
		mockSuccess();
		const { findByText } = render(HomeScreenHarness, {
			props: { client: createTestClient() },
		});
		await findByText('Dự báo mưa lớn tại miền Bắc');

		await fireEvent.click(await findByText('Kỹ thuật'));
		await waitFor(() =>
			expect(apiMock.listNews).toHaveBeenCalledWith({
				category: 'KY_THUAT',
				regionCode: '01',
				limit: 20,
			}),
		);
	});

	it('shows empty states for unavailable weather, empty news and zero unread notifications', async () => {
		apiMock.getHousehold.mockResolvedValue(householdResponse);
		apiMock.currentWeather.mockResolvedValue({
			available: false,
			reason: 'WEATHER_UNAVAILABLE',
			location: { provinceCode: '01', communeCode: '00001' },
			alerts: [],
		});
		apiMock.listNews.mockResolvedValue([]);
		apiMock.listNotifications.mockResolvedValue({ items: [], unreadCount: 0 });

		const { findByText, getByRole, queryByText } = render(HomeScreenHarness, {
			props: { client: createTestClient() },
		});

		expect(await findByText('Chưa cập nhật được thời tiết cho địa bàn này.')).toBeTruthy();
		expect(await findByText('Hiện không có cảnh báo thời tiết.')).toBeTruthy();
		expect(await findByText('Chưa có tin tức')).toBeTruthy();
		const notificationButton = getByRole('button', { name: 'Thông báo' });
		expect(notificationButton.textContent?.trim()).toBe('');
		expect(queryByText('Tin tức nhà nông')).toBeTruthy();
	});

	it('shows error states with retry for weather and news', async () => {
		apiMock.getHousehold.mockResolvedValue(householdResponse);
		apiMock.currentWeather.mockRejectedValue(new Error('Mất kết nối thời tiết'));
		apiMock.listNews.mockRejectedValue(new Error('Mất kết nối tin tức'));
		apiMock.listNotifications.mockResolvedValue({ items: [], unreadCount: 0 });

		const { findByText, findAllByRole } = render(HomeScreenHarness, {
			props: { client: createTestClient() },
		});

		expect(await findByText('Không tải được thời tiết')).toBeTruthy();
		expect(await findByText('Không tải được tin tức')).toBeTruthy();
		expect((await findAllByRole('button', { name: 'Thử lại' })).length).toBe(2);
		expect(apiMock.currentWeather).toHaveBeenCalledOnce();
	});

	it('shows household error and recovers when retry succeeds', async () => {
		apiMock.getHousehold
			.mockRejectedValueOnce(new Error('Hồ sơ tạm lỗi'))
			.mockResolvedValue(householdResponse);
		apiMock.currentWeather.mockResolvedValue(weatherResponse);
		apiMock.listNews.mockResolvedValue([newsArticle]);
		apiMock.listNotifications.mockResolvedValue(notificationsResponse);

		const { findByText, getByRole } = render(HomeScreenHarness, {
			props: { client: createTestClient() },
		});

		expect(await findByText('Không tải được hồ sơ hộ')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(await findByText('Hộ Dữ Liệu Thật')).toBeTruthy();
		expect(apiMock.getHousehold).toHaveBeenCalledTimes(2);
	});

	it('shows notifications error and recovers when retry succeeds', async () => {
		apiMock.getHousehold.mockResolvedValue(householdResponse);
		apiMock.currentWeather.mockResolvedValue(weatherResponse);
		apiMock.listNews.mockResolvedValue([newsArticle]);
		apiMock.listNotifications
			.mockRejectedValueOnce(new Error('Thông báo tạm lỗi'))
			.mockResolvedValue(notificationsResponse);

		const { findByText, findByRole, getByRole } = render(HomeScreenHarness, {
			props: { client: createTestClient() },
		});

		expect(await findByText('Không tải được thông báo')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(await findByRole('button', { name: 'Thông báo, 1 tin mới' })).toBeTruthy();
		expect(apiMock.listNotifications).toHaveBeenCalledTimes(2);
	});
});
