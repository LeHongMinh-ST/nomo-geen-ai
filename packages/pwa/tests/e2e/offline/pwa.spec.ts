import { expect, test } from '../fixtures';

test.describe('PWA native behaviors', () => {
	test('trang chủ có meta app, font self-host, manifest và service worker', async ({ page }) => {
		const errors: string[] = [];
		page.on('pageerror', (error) => errors.push(error.message));

		await page.goto('/home');
		await expect(page.getByText(/Chào buổi (sáng|chiều|tối)/)).toBeVisible();
		await expect
			.poll(() => page.evaluate(() => document.fonts.check('16px "SF Pro Display"')))
			.toBe(true);

		const meta = await page.evaluate(() => {
			const get = (selector: string) =>
				document.querySelector(selector)?.getAttribute('content') ?? '';
			const style = getComputedStyle(document.body);
			const askLink = document.querySelector('button[aria-label="Hỏi AI"]');
			if (!askLink) throw new Error('Missing ask button');
			const linkStyle = getComputedStyle(askLink);
			return {
				viewport: get('meta[name="viewport"]'),
				appleCapable: get('meta[name="apple-mobile-web-app-capable"]'),
				mobileCapable: get('meta[name="mobile-web-app-capable"]'),
				theme: get('meta[name="theme-color"]'),
				appleIcon: (() => {
					const href = document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href');
					return href ? new URL(href, window.location.origin).pathname : null;
				})(),
				overscroll: style.overscrollBehaviorY,
				touchAction: getComputedStyle(document.documentElement).touchAction,
				linkSelect: linkStyle.userSelect,
				displayMode: document.documentElement.dataset.displayMode,
			};
		});

		expect(meta.viewport).toContain('viewport-fit=cover');
		expect(meta.appleCapable).toBe('yes');
		expect(meta.mobileCapable).toBe('yes');
		expect(meta.theme).toBe('#EEF7FC');
		expect(meta.appleIcon).toBe('/apple-touch-icon.png');
		expect(meta.overscroll).toBe('none');
		expect(meta.touchAction).toBe('manipulation');
		expect(meta.linkSelect).toBe('none');
		expect(meta.displayMode).toMatch(/browser|standalone/);

		const manifestResponse = await page.request.get('/manifest.webmanifest');
		expect(manifestResponse.ok()).toBe(true);
		const manifest = await manifestResponse.json();
		expect(manifest.display).toBe('standalone');
		expect(manifest.display_override).toContain('standalone');
		expect(manifest.orientation).toBe('portrait-primary');
		expect(manifest.start_url).toBe('/');
		expect(manifest.scope).toBe('/');
		expect(manifest.theme_color).toBe('#EEF7FC');
		expect(manifest.icons).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }),
				expect.objectContaining({ src: '/icon-512.png', sizes: '512x512', type: 'image/png' }),
				expect.objectContaining({
					src: '/icon-512-maskable.png',
					sizes: '512x512',
					purpose: 'maskable',
				}),
			]),
		);

		const swUrl = await page.evaluate(async () => {
			const registration = await navigator.serviceWorker.ready;
			return registration.active?.scriptURL ?? '';
		});
		expect(swUrl).toContain('/sw.js');
		expect(errors).toEqual([]);
	});

	test('màu thanh trạng thái khớp nền mép trên của từng màn', async ({ page }) => {
		const mismatch = async () => {
			// Just below the 12px StatusEdge, where the screen's own background starts.
			const png = await page.screenshot({ clip: { x: 4, y: 14, width: 1, height: 1 } });
			return page.evaluate(async (data) => {
				const image = new Image();
				image.src = `data:image/png;base64,${data}`;
				await image.decode();
				const context = document.createElement('canvas').getContext('2d');
				if (!context) throw new Error('Missing canvas');
				context.drawImage(image, 0, 0);
				const theme = document.querySelector('meta[name="theme-color"]')?.getAttribute('content');
				const channels = [1, 3, 5].map((i) => Number.parseInt(theme?.slice(i, i + 2) ?? '', 16));
				const pixel = context.getImageData(0, 0, 1, 1).data;
				return Math.max(...channels.map((value, i) => Math.abs(value - pixel[i])));
			}, png.toString('base64'));
		};
		for (const path of [
			'/home',
			'/weather',
			'/history',
			'/farm',
			'/farm?view=care',
			'/voice',
			'/notifications',
			'/profile/info',
			'/profile/settings',
			'/profile/support',
			'/khong-ton-tai',
		]) {
			await page.goto(path);
			await expect.poll(mismatch, { message: path }).toBeLessThanOrEqual(4);
		}
	});

	test('trang lỗi 404 dùng +error.svelte tiếng Việt', async ({ page }) => {
		await page.goto('/khong-ton-tai');

		await expect(
			page.getByRole('heading', { level: 1, name: 'Không tìm thấy trang' }),
		).toBeVisible();
		await expect(page.getByRole('link', { name: 'Về trang chủ' })).toBeVisible();
	});

	test('kiểm tra cập nhật service worker sau điều hướng client', async ({ page }) => {
		await page.addInitScript(() => {
			const updates: number[] = [];
			(window as Window & { __swUpdates?: number[] }).__swUpdates = updates;
			const registrationPrototype = ServiceWorkerRegistration.prototype;
			const original = registrationPrototype.update;
			registrationPrototype.update = function update(this: ServiceWorkerRegistration) {
				updates.push(updates.length + 1);
				return original.call(this);
			};
		});
		await page.goto('/home');
		await page.evaluate(() => navigator.serviceWorker.ready);
		await page.getByRole('button', { name: 'Hỏi AI', exact: true }).first().click();
		await expect(page).toHaveURL(/\/voice$/);
		await expect(page).toHaveTitle('NomoGreen AI - Trợ lý AI');
		await expect
			.poll(() =>
				page.evaluate(
					() => (window as Window & { __swUpdates?: number[] }).__swUpdates?.length ?? 0,
				),
			)
			.toBeGreaterThan(0);
	});

	test('trang chủ không còn nút cài ứng dụng nhưng vẫn xử lý beforeinstallprompt', async ({
		page,
	}) => {
		await page.goto('/home');
		await page.waitForFunction(() => document.documentElement.dataset.displayMode !== undefined);
		expect(await page.evaluate(() => document.documentElement.dataset.displayMode)).toMatch(
			/browser|standalone/,
		);

		const handled = await page.evaluate(() => {
			const event = new Event('beforeinstallprompt', { cancelable: true });
			Object.assign(event, {
				prompt: async () => {},
				userChoice: Promise.resolve({ outcome: 'accepted', platform: 'web' }),
			});
			window.dispatchEvent(event);
			return event.defaultPrevented;
		});
		expect(handled).toBe(true);
		await expect(page.getByRole('button', { name: 'Cài ứng dụng' })).toHaveCount(0);
		await expect(page.getByText('Trên iPhone: chọn Chia sẻ')).toHaveCount(0);
	});
});

test.describe('Phạm vi UI MVP AI-first', () => {
	test('/setup đã bị xoá (404) và không còn lối chính tới expert/community/news', async ({
		page,
	}) => {
		await page.goto('/setup');
		await expect(
			page.getByRole('heading', { level: 1, name: 'Không tìm thấy trang' }),
		).toBeVisible();

		const deadLinks = 'a[href="/expert"], a[href="/community"], a[href^="/setup"]';
		await page.goto('/home');
		await expect(page.getByRole('button', { name: 'Hỏi AI', exact: true }).first()).toBeVisible();
		await expect(page.locator('a[href="/voice"]')).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Trang chủ' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Hồ sơ vườn' })).toBeVisible();
		await expect(page.locator(deadLinks)).toHaveCount(0);
		await expect(page.getByText('Tin tức nhà nông')).toHaveCount(0);

		await page.goto('/profile');
		await expect(page.locator(deadLinks)).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Tiện ích' })).toHaveCount(0);

		await page.goto('/design-system');
		await expect(page.getByRole('heading', { level: 1, name: 'Design System v2' })).toBeVisible();
		await expect(page.getByText('Luồng onboarding mẫu')).toBeVisible();
	});

	test('route tĩnh /expert và /community đã bị xoá (404)', async ({ page }) => {
		for (const path of ['/expert', '/community']) {
			await page.goto(path);
			await expect(
				page.getByRole('heading', { level: 1, name: 'Không tìm thấy trang' }),
			).toBeVisible();
		}
	});
});

test.describe('Design System interactions', () => {
	test('Chữ lớn ×1,15 và mọi nền xanh đậm có chữ trắng', async ({ page }) => {
		await page.goto('/design-system');
		await expect(page.getByRole('heading', { level: 1, name: 'Design System v2' })).toBeVisible();

		await page.getByRole('button', { name: 'Chữ lớn ×1,15' }).click();
		await expect
			.poll(() =>
				page.evaluate(() => {
					const heading = document.querySelector('h1.type-display');
					if (!heading) throw new Error('Missing heading');
					return {
						root: getComputedStyle(document.documentElement).fontSize,
						heading: getComputedStyle(heading).fontSize,
						tabFits: Array.from(document.querySelectorAll('[role="tab"]')).every(
							(tab) => tab.scrollWidth <= tab.clientWidth,
						),
					};
				}),
			)
			.toEqual({ root: '18.4px', heading: '29.9px', tabFits: true });

		await page.getByRole('button', { name: 'Chữ thường' }).click();
		await expect
			.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).fontSize))
			.toBe('16px');

		const colors = await page.evaluate(() => {
			const buttons = [...document.querySelectorAll('button')];
			const byText = (text: string) => {
				const button = buttons.find((b) => b.textContent?.includes(text));
				if (!button) throw new Error(`Missing button: ${text}`);
				return button;
			};
			const primary = byText('Chụp ảnh');
			const verdictCta = byText('Ghi nhận thu hoạch');
			const selectedCrop = buttons.find(
				(b) => b.getAttribute('aria-pressed') === 'true' && b.textContent?.includes('Cải ngọt'),
			);
			if (!selectedCrop) throw new Error('Missing selected crop chip');
			const aiNav = document.querySelector('button[aria-label="Hỏi AI"]');
			if (!aiNav) throw new Error('Missing voice nav button');
			const input = document.querySelector('input');
			if (!input) throw new Error('Missing input');
			const read = (element: Element) => {
				const style = getComputedStyle(element);
				return { color: style.color, background: style.backgroundColor };
			};
			return {
				primary: read(primary),
				verdictCta: read(verdictCta),
				selectedCrop: read(selectedCrop),
				aiNav: read(aiNav),
				inputFontSize: getComputedStyle(input).fontSize,
			};
		});

		expect(colors.primary).toEqual({ color: 'rgb(255, 255, 255)', background: 'rgb(30, 139, 60)' });
		expect(colors.verdictCta).toEqual({
			color: 'rgb(255, 255, 255)',
			background: 'rgb(30, 139, 60)',
		});
		expect(colors.selectedCrop).toEqual({
			color: 'rgb(255, 255, 255)',
			background: 'rgb(30, 139, 60)',
		});
		expect(colors.aiNav.color).toBe('rgb(255, 255, 255)');
		expect(colors.aiNav.background).toBe('rgb(46, 158, 71)');
		expect(parseFloat(colors.inputFontSize)).toBeGreaterThanOrEqual(16);
	});

	test('bottom sheet, hộp thoại xác nhận và toast hoạt động', async ({ page }) => {
		await page.goto('/design-system');

		await page.getByRole('button', { name: 'Mở bottom sheet' }).click();
		const sheet = page.getByRole('dialog');
		await expect(sheet).toBeVisible();
		await expect(sheet).toContainText('Ghi lại việc vừa làm');
		await page.keyboard.press('Escape');
		await expect(sheet).toBeHidden();

		await page.getByRole('button', { name: 'Mở hộp thoại' }).click();
		const confirm = page.getByRole('alertdialog');
		await expect(confirm).toBeVisible();
		await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
		await expect(confirm).toBeHidden();
		await expect(page.getByRole('status').filter({ hasText: 'Đã lưu vào nhật ký' })).toBeVisible();
	});

	test('gallery component base và 0-text mới mở được ActionSheet, IntentClarify và thẻ nháp', async ({
		page,
	}) => {
		await page.goto('/design-system');
		await expect(page.getByText('Form & chọn liệu')).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Em sẽ lưu' })).toBeAttached();

		await page.getByRole('button', { name: 'Mở ActionSheet mẫu' }).click();
		const actionSheet = page.getByRole('dialog');
		await expect(actionSheet).toBeVisible();
		await expect(actionSheet).toContainText('Chọn hành động mẫu');
		await page.keyboard.press('Escape');
		await expect(actionSheet).toBeHidden();

		await page.getByRole('button', { name: 'Thử phân loại ý định' }).click();
		await expect(page.getByRole('dialog')).toContainText('Bạn muốn làm gì?');
	});
});
