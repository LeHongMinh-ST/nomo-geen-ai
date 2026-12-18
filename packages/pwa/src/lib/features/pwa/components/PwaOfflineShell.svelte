<script lang="ts">
	import { onMount } from 'svelte';
	import { authState } from '#lib/features/auth';
	import { appOutbox, isCareTaskPayload, type OutboxItem } from '#lib/offline';
	import { formatOfflineCacheTime } from '#lib/query/offline-cache.svelte';
	import { pwaComponentsCopy } from '../constants';
	import type { SyncEntryKind, SyncEntryStatus, SyncQueueEntry } from '../types';
	import OfflineBanner from './OfflineBanner.svelte';
	import SyncQueueSheet from './SyncQueueSheet.svelte';

	let offline = $state(typeof navigator !== 'undefined' ? navigator.onLine === false : false);
	let queueOpen = $state(false);
	let lastSyncedAt = $state<number | null>(null);
	let items = $state<OutboxItem[]>([]);

	const copy = pwaComponentsCopy.offlineQueue;
	const hasSession = $derived(authState.session !== null);
	const pendingCount = $derived(items.length);
	const syncing = $derived(items.some((item) => item.status === 'sending'));
	const lastSyncedLabel = $derived(
		lastSyncedAt === null ? undefined : formatOfflineCacheTime(lastSyncedAt),
	);

	function entryTitle(item: OutboxItem): string {
		if (!item.payload || typeof item.payload !== 'object') return copy.other;
		const payload = item.payload as Record<string, unknown>;
		if (isCareTaskPayload(item.payload)) {
			const title = payload.taskTitle?.toString() || payload.taskId?.toString() || '';
			switch (payload.action) {
				case 'complete':
					return copy.careComplete(title);
				case 'skip':
					return copy.careSkip(title);
				case 'reschedule':
					return copy.careReschedule(
						title,
						payload.dueDate?.toString() ?? '',
						payload.dueTime?.toString() ?? '',
					);
			}
		}
		switch (payload.kind) {
			case 'voice_audio':
				return copy.voice;
			case 'diagnosis_photo':
				return copy.photo;
			case 'capture_confirm':
				return copy.confirm;
			case 'capture_turn': {
				const input = payload.input as Record<string, unknown> | undefined;
				const text = input && typeof input.text === 'string' ? input.text : '';
				return copy.turn(text.slice(0, 48));
			}
			default:
				return copy.other;
		}
	}

	function entrySubtitle(item: OutboxItem): string | undefined {
		if (isCareTaskPayload(item.payload) && item.payload.action === 'skip') {
			const reason = item.payload.reason?.trim();
			return reason ? copy.skipReason(reason) : undefined;
		}
		return undefined;
	}

	function entryKind(item: OutboxItem): SyncEntryKind {
		if (!item.payload || typeof item.payload !== 'object') return 'other';
		const kind = (item.payload as Record<string, unknown>).kind;
		if (kind === 'voice_audio') return 'voice';
		if (kind === 'diagnosis_photo') return 'image';
		if (kind === 'capture_turn' || kind === 'capture_confirm' || kind === 'care_task') {
			return 'log';
		}
		return 'other';
	}

	function entryStatus(item: OutboxItem): SyncEntryStatus {
		if (item.status === 'sending') return 'syncing';
		if (item.status === 'failed') return 'failed';
		return 'pending';
	}

	const queueEntries = $derived<SyncQueueEntry[]>(
		items.map((item) => ({
			id: String(item.id ?? item.idempotencyKey),
			title: entryTitle(item),
			subtitle: entrySubtitle(item),
			kind: entryKind(item),
			status: entryStatus(item),
			...(item.status === 'failed' && item.lastError ? { error: item.lastError } : {}),
			updatedAtLabel: copy.createdAt(formatOfflineCacheTime(item.createdAt)),
		})),
	);

	onMount(() => {
		const syncOnline = () => {
			offline = typeof navigator !== 'undefined' && navigator.onLine === false;
		};
		syncOnline();
		window.addEventListener('online', syncOnline);
		window.addEventListener('offline', syncOnline);
		const unsubscribe = appOutbox.subscribe((event) => {
			if (event.type === 'processed') lastSyncedAt = Date.now();
			items = event.type === 'changed' ? event.items : appOutbox.items;
		});
		items = appOutbox.items;
		void appOutbox.ready().then(() => {
			items = appOutbox.items;
		});
		return () => {
			window.removeEventListener('online', syncOnline);
			window.removeEventListener('offline', syncOnline);
			unsubscribe();
		};
	});

	$effect(() => {
		// Re-read the queue whenever the active household/session scope changes.
		const scope = authState.session?.household.householdId ?? null;
		if (!scope) {
			queueOpen = false;
			return;
		}
		items = appOutbox.items;
	});

	function retry(id?: string): void {
		if (id === undefined) {
			void appOutbox.drain();
			return;
		}
		const numericId = Number(id);
		if (Number.isFinite(numericId)) void appOutbox.retry(numericId);
	}

	function discard(id: string): void {
		const numericId = Number(id);
		if (Number.isFinite(numericId)) void appOutbox.discard(numericId);
	}
</script>

{#if hasSession}
	<div
		class="pointer-events-none fixed inset-x-0 top-0 z-50 mx-auto flex w-full max-w-[520px] flex-col px-3 pt-[calc(env(safe-area-inset-top,0px)+8px)]"
	>
		<div class="pointer-events-auto">
			<OfflineBanner
				{offline}
				{pendingCount}
				{syncing}
				{lastSyncedLabel}
				onRetry={() => retry()}
				onOpenQueue={() => (queueOpen = true)}
			/>
		</div>
	</div>

	<SyncQueueSheet
		bind:open={queueOpen}
		items={queueEntries}
		{offline}
		{syncing}
		onRetry={retry}
		onDiscard={discard}
		onSyncAll={() => retry()}
	/>
{/if}
