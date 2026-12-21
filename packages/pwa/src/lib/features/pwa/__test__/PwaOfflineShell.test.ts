import { fireEvent, render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authState } from '#lib/features/auth';
import { appOutbox } from '#lib/offline';
import PwaOfflineShell from '../components/PwaOfflineShell.svelte';

function setSession(): void {
	authState.session = {
		account: {
			accountId: 'acc-1',
			loginIdentifier: 'a@nomogreen.local',
			role: 'FARMER',
			status: 'ACTIVE',
		},
		household: {
			householdId: 'hh-1',
			displayName: 'Hộ Dữ Liệu',
			provinceCode: '01',
			communeCode: '00001',
			textScale: 'normal',
			voiceEnabled: true,
			notifyWeather: true,
			notifyDiagnosis: true,
			notifyCapture: true,
			reminderEnabled: true,
			quietHoursStart: null,
			quietHoursEnd: null,
			goals: [],
			sensitiveGroups: [],
		},
	};
}

describe('PwaOfflineShell (app shell offline UI)', () => {
	beforeEach(async () => {
		setSession();
		await appOutbox.clear();
	});

	afterEach(async () => {
		authState.session = null;
		await appOutbox.clear();
		vi.restoreAllMocks();
	});

	it('shows offline banner with pending count and opens the queue sheet', async () => {
		const onlineSpy = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
		await appOutbox.enqueue({
			clientTurnId: 'care-complete-task-1-v1',
			idempotencyKey: 'care-complete-task-1-v1',
			modality: 'care',
			payload: {
				kind: 'care_task',
				action: 'complete',
				taskId: 'task-1',
				taskTitle: 'Tưới nước',
			},
		});

		const { findByText, findByRole, getByRole, getByText } = render(PwaOfflineShell);
		expect(await findByText('Đang offline')).toBeTruthy();
		expect(await findByText(/1 thao tác đang chờ mạng/)).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Xem hàng đợi' }));
		const dialog = await findByRole('dialog');
		expect(dialog.textContent).toContain('Hàng đợi đồng bộ');
		expect(dialog.textContent).toContain('Hoàn thành: Tưới nước');
		expect(getByText('Chờ mạng')).toBeTruthy();
		expect(onlineSpy).toHaveBeenCalled();
	});

	it('renders nothing while logged out', () => {
		authState.session = null;
		const { queryByText, queryByRole } = render(PwaOfflineShell);
		expect(queryByText('Đang offline')).toBeNull();
		expect(queryByRole('dialog')).toBeNull();
	});
});
